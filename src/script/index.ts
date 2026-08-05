import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import {
  buildCliArgs,
  buildCommandArgv,
  describeEntry,
  findCatalogEntry,
  formatCommandPreview,
  getRequiredFlags,
  groupCatalogEntries,
  loadCatalog,
  summarizeCatalog,
} from './catalog.js';
import { buildEabToolDefinitions, selectEntryForCommand } from './toolRegistry.js';
import { analyzeIntent, explainEabCommand, findRelevantEabTool, retrieveAnswer, searchCatalog } from './nl.js';
import { MessageLogger } from './messages.js';
import { resolveEabToolPath } from './pathResolver.js';
import type { CatalogEntry, PendingRequest, ResolvedToolPathResult, ToolDefinition } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '..');
const csvPath = join(projectRoot, 'generated_eab_tools_cli_reference.csv');
const messagesPath = join(projectRoot, 'messages.json');

if (!existsSync(messagesPath)) {
  mkdirSync(dirname(messagesPath), { recursive: true });
  writeFileSync(messagesPath, JSON.stringify({ serverName: 'EAB MCP server', messages: [], pendingRequests: [] }, null, 2), 'utf8');
}

const logger = new MessageLogger(messagesPath);
const catalog = loadCatalog(csvPath);
const groups = groupCatalogEntries(catalog);
const typedToolDefinitions = buildEabToolDefinitions(catalog);
logger.append('system', 'startup', {
  serverName: 'EAB MCP server',
  csvPath,
  catalogSummary: summarizeCatalog(catalog),
  typedTools: typedToolDefinitions.length,
});

const server = new Server(
  {
    name: 'EAB MCP server',
    version: '2.1.0',
  },
  {
    capabilities: {
      tools: {},
    },
  },
);

function findCommandEntry(commandName: string, targetChip?: string): CatalogEntry | undefined {
  return findCatalogEntry(catalog, commandName, targetChip);
}

function buildExecutionResult(args: { toolPath: string; argv: string[] }): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const { toolPath, argv } = args;
  return new Promise((resolvePromise) => {
    const child = spawn(toolPath, argv, {
      windowsHide: true,
      shell: false,
    });

    let stdout = '';
    let stderr = '';

    child.stdout?.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('close', (code) => {
      resolvePromise({
        exitCode: code ?? -1,
        stdout,
        stderr,
      });
    });
  });
}

function summarizeRequest(entry: CatalogEntry | undefined, commandName: string, cliArgs: string[]): string {
  if (!entry) {
    return `${commandName} ${cliArgs.join(' ')}`.trim();
  }

  return `${describeEntry(entry)} | preview: ${cliArgs.join(' ') || '(no extra arguments)'}`;
}

function hasRequiredFlags(entry: CatalogEntry, cliArgs: string[]): string[] {
  const present = new Set(cliArgs.map((value) => value.trim().toLowerCase()));
  return getRequiredFlags(entry).filter((flag) => !present.has(flag.trim().toLowerCase()));
}

function missingToolPathResponse(resolvedToolPath: ResolvedToolPathResult) {
  return {
    status: resolvedToolPath.status,
    message: 'EAB_TOOL_PATH is missing or invalid.',
    instructions: resolvedToolPath.instructions,
    discoveredPaths: resolvedToolPath.discoveredPaths,
    requiredSteps: [
      'Search common EVE Asset Builder installation folders for eab_tools.exe.',
      'If multiple valid executables are found, present them to the user and wait for a selection.',
      'If none are found, ask the user to provide the full path to eab_tools.exe.',
    ],
  };
}

async function prepareToolCall(input: unknown) {
  const payload = (input ?? {}) as {
    EAB_TOOL_PATH?: string;
    commandName?: string;
    targetChip?: string;
    cliArgs?: string[];
  };

  const commandName = payload.commandName?.trim();
  if (!commandName) {
    return {
      status: 'invalid_request',
      message: 'Missing commandName.',
    };
  }

  const resolvedToolPath = await resolveEabToolPath(payload.EAB_TOOL_PATH);
  if (resolvedToolPath.status !== 'valid' || !resolvedToolPath.selectedPath) {
    logger.append('outbound', 'prepare_tool_call', {
      status: resolvedToolPath.status,
      commandName,
      instructions: resolvedToolPath.instructions,
      discoveredPaths: resolvedToolPath.discoveredPaths,
    });

    return {
      status: resolvedToolPath.status,
      message: 'EAB_TOOL_PATH is missing or invalid.',
      instructions: resolvedToolPath.instructions,
      discoveredPaths: resolvedToolPath.discoveredPaths,
      requiredSteps: [
        'Search common EVE Asset Builder installation folders for eab_tools.exe.',
        'If multiple valid executables are found, present them to the user and wait for a selection.',
        'If none are found, ask the user to provide the full path to eab_tools.exe.',
      ],
    };
  }

  const entry = findCommandEntry(commandName, payload.targetChip);
  if (!entry) {
    return {
      status: 'unknown_command',
      message: `Unknown commandName: ${commandName}`,
      availableCommands: Array.from(new Set(catalog.map((item) => `${item.commandName} (${item.targetChip})`))).sort(),
    };
  }

  const cliArgs = payload.cliArgs ?? [];
  const missingRequiredFlags = hasRequiredFlags(entry, cliArgs);
  const requestId = randomUUID();
  const request: PendingRequest = {
    requestId,
    timestamp: new Date().toISOString(),
    commandName: entry.commandName,
    toolPath: resolvedToolPath.selectedPath,
    cliArgs,
    summary: summarizeRequest(entry, commandName, cliArgs),
    confirmationRequired: true,
    catalogEntry: entry,
  };

  logger.addPendingRequest(request);
  logger.append('outbound', 'prepare_tool_call', {
    requestId,
    commandName: entry.commandName,
    targetChip: entry.targetChip,
    toolPath: resolvedToolPath.selectedPath,
    cliArgs,
    missingRequiredFlags,
    summary: request.summary,
    confirmationRequired: true,
  });

  return {
    status: 'confirmation_required',
    requestId,
    toolPath: resolvedToolPath.selectedPath,
    commandName: entry.commandName,
    targetChip: entry.targetChip,
    summary: request.summary,
    cliArgs,
    missingRequiredFlags,
    catalogEntry: entry,
    message: 'Please confirm the options with the user before execution.',
    confirmationPrompt: {
      title: 'Confirm EAB tool execution',
      body: request.summary,
    },
  };
}

async function executeToolCall(input: unknown) {
  const payload = (input ?? {}) as {
    requestId?: string;
    EAB_TOOL_PATH?: string;
    confirm?: boolean;
  };

  if (!payload.requestId) {
    return {
      status: 'invalid_request',
      message: 'Missing requestId.',
    };
  }

  const pending = logger.getPendingRequest(payload.requestId);
  if (!pending) {
    return {
      status: 'unknown_request',
      message: `No pending request found for ${payload.requestId}.`,
    };
  }

  if (!payload.confirm) {
    return {
      status: 'awaiting_confirmation',
      message:
        'Execution is blocked until the user confirms the exact options. ' +
        'Review the command with the user; use update_eab_tool_call to add/remove/change options, then call this tool again with confirm=true.',
      summary: pending.summary,
      cliArgs: pending.cliArgs,
      options: pending.options,
      pendingRequest: pending,
    };
  }

  const resolvedToolPath = await resolveEabToolPath(payload.EAB_TOOL_PATH ?? pending.toolPath);
  if (resolvedToolPath.status !== 'valid' || !resolvedToolPath.selectedPath) {
    return {
      status: resolvedToolPath.status,
      message: 'EAB_TOOL_PATH is missing or invalid.',
      instructions: resolvedToolPath.instructions,
      discoveredPaths: resolvedToolPath.discoveredPaths,
    };
  }

  const entry = pending.catalogEntry;
  const argv = entry ? buildCommandArgv(entry, pending.cliArgs) : [pending.commandName, ...pending.cliArgs];
  const result = await buildExecutionResult({
    toolPath: resolvedToolPath.selectedPath,
    argv,
  });

  const outputPayload = {
    requestId: pending.requestId,
    commandName: pending.commandName,
    toolPath: resolvedToolPath.selectedPath,
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
  };
  logger.append('outbound', 'execute_tool_call', outputPayload);
  logger.removePendingRequest(pending.requestId);

  return {
    status: result.exitCode === 0 ? 'completed' : 'failed',
    ...outputPayload,
  };
}

/**
 * Run a generated typed tool (eab_*).
 *
 * Execution is ALWAYS gated behind a user confirmation: this function only
 * builds the command and returns a confirmation_required response with a
 * requestId. The caller must review the options (optionally adjusting them
 * with update_eab_tool_call) and then run execute_eab_tool_call with
 * confirm=true to actually invoke eab_tools.exe.
 */
async function runTypedCommand(toolName: string, input: unknown) {
  const payload = (input ?? {}) as Record<string, unknown>;
  const commandName = toolName.replace(/^eab_/, '');

  const entry = selectEntryForCommand(groups, commandName, typeof payload.chip_gen === 'string' ? payload.chip_gen : undefined);
  if (!entry) {
    return {
      status: 'unknown_command',
      message: `Unknown command group: ${commandName}`,
    };
  }

  const resolvedToolPath = await resolveEabToolPath(typeof payload.EAB_TOOL_PATH === 'string' ? payload.EAB_TOOL_PATH : undefined);
  if (resolvedToolPath.status !== 'valid' || !resolvedToolPath.selectedPath) {
    return missingToolPathResponse(resolvedToolPath);
  }

  // Everything except the control keys is treated as a typed option.
  const options: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (key === 'EAB_TOOL_PATH' || key === 'chip_gen') {
      continue;
    }
    options[key] = value;
  }

  const { cliArgs, missingRequired } = buildCliArgs(entry, options);
  const displayCommand = `${entry.chipGen ? `${entry.chipGen} ` : ''}${entry.commandName}`;
  const summary = `${describeEntry(entry)} | preview: ${formatCommandPreview(resolvedToolPath.selectedPath, displayCommand, cliArgs)}`;

  const requestId = randomUUID();
  const request: PendingRequest = {
    requestId,
    timestamp: new Date().toISOString(),
    commandName: entry.commandName,
    toolPath: resolvedToolPath.selectedPath,
    cliArgs,
    options,
    chipGen: entry.chipGen,
    summary,
    confirmationRequired: true,
    catalogEntry: entry,
  };

  logger.addPendingRequest(request);
  logger.append('outbound', toolName, {
    status: 'confirmation_required',
    requestId,
    commandName: entry.commandName,
    targetChip: entry.targetChip,
    summary,
    missingRequired,
  });

  return {
    status: 'confirmation_required',
    requestId,
    toolPath: resolvedToolPath.selectedPath,
    commandName: entry.commandName,
    targetChip: entry.targetChip,
    summary,
    options,
    cliArgs,
    missingRequired,
    message:
      'Execution is blocked until you confirm. Review the options below, ask the user if they are OK, ' +
      'use update_eab_tool_call to add/remove/change any option, then run execute_eab_tool_call with confirm=true.',
    confirmationPrompt: {
      title: 'Confirm EAB tool execution',
      body: summary,
      question: 'Are these options OK? Do you want to add, remove, or change any option before running?',
    },
  };
}

/**
 * Modify the options of a pending request before execution: merge new values,
 * remove keys, or (for raw prepare requests) replace the CLI args entirely.
 * The command is NOT executed here — the caller must still confirm via
 * execute_eab_tool_call with confirm=true.
 */
function updateEabToolCall(input: unknown) {
  const payload = (input ?? {}) as {
    requestId?: string;
    options?: Record<string, unknown>;
    remove?: string[];
    cliArgs?: string[];
  };

  if (!payload.requestId) {
    return {
      status: 'invalid_request',
      message: 'Missing requestId.',
    };
  }

  const pending = logger.getPendingRequest(payload.requestId);
  if (!pending) {
    return {
      status: 'unknown_request',
      message: `No pending request found for ${payload.requestId}.`,
    };
  }

  if (pending.options) {
    // Typed request: merge / remove structured options, then rebuild cliArgs.
    const updated: Record<string, unknown> = { ...pending.options };
    if (payload.options && typeof payload.options === 'object') {
      for (const [key, value] of Object.entries(payload.options)) {
        if (value === null || value === undefined || value === '' || value === false) {
          delete updated[key];
        } else {
          updated[key] = value;
        }
      }
    }
    if (Array.isArray(payload.remove)) {
      for (const key of payload.remove) {
        delete updated[key.replace(/-/g, '_')];
        delete updated[key];
      }
    }

    pending.options = updated;
    const entry = pending.catalogEntry;
    if (entry) {
      const { cliArgs } = buildCliArgs(entry, updated);
      pending.cliArgs = cliArgs;
      const displayCommand = `${entry.chipGen ? `${entry.chipGen} ` : ''}${entry.commandName}`;
      pending.summary = `${describeEntry(entry)} | preview: ${formatCommandPreview(pending.toolPath ?? 'eab_tools.exe', displayCommand, cliArgs)}`;
    }
  } else if (Array.isArray(payload.cliArgs)) {
    // Raw prepare request: replace the raw CLI argument list.
    pending.cliArgs = payload.cliArgs;
    pending.summary = `${pending.commandName} ${payload.cliArgs.join(' ')}`.trim();
  }

  logger.updatePendingRequest(pending);
  logger.append('outbound', 'update_eab_tool_call', {
    requestId: pending.requestId,
    commandName: pending.commandName,
    summary: pending.summary,
    cliArgs: pending.cliArgs,
  });

  return {
    status: 'updated',
    requestId: pending.requestId,
    commandName: pending.commandName,
    summary: pending.summary,
    cliArgs: pending.cliArgs,
    options: pending.options,
    message:
      'Options updated. Show the new preview to the user for a final check, then run execute_eab_tool_call with confirm=true to execute.',
    confirmationPrompt: {
      title: 'Confirm EAB tool execution',
      body: pending.summary,
      question: 'Are these options OK now? You can still adjust them before running.',
    },
  };
}

/** Natural-language bridge: describe the task -> recommend the EAB command to use. */
function suggestEabCommand(input: unknown) {
  const payload = (input ?? {}) as { request?: string; targetChip?: string };
  const request = payload.request?.trim();
  if (!request) {
    return {
      status: 'invalid_request',
      message: 'Missing request (natural-language description of the task).',
    };
  }

  const hits = searchCatalog(catalog, request);
  const intent = analyzeIntent(request);

  if (hits.length === 0) {
    return {
      status: 'no_match',
      message: `No EAB command matches the request: "${request}"`,
      intent,
      tip: 'Describe the asset type (image / font / audio / video / animation / flash) and the action (convert / validate / program / compress).',
    };
  }

  const best = hits[0];
  return {
    status: 'ok',
    request,
    intent,
    suggested_command: best.entry.commandName,
    targetChip: payload.targetChip ?? best.entry.targetChip,
    mcpTool: `eab_${best.entry.commandName}`,
    explanation: describeEntry(best.entry),
    example: formatCommandPreview('eab_tools.exe', `${best.entry.chipGen ? `${best.entry.chipGen} ` : ''}${best.entry.commandName}`, []),
    next_step: `Call eab_${best.entry.commandName} with the required options (confirm=false for a preview), or prepare_eab_tool_call with commandName="${best.entry.commandName}".`,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Tool registry
// ─────────────────────────────────────────────────────────────────────────────
const genericTools: ToolDefinition[] = [
  {
    name: 'list_eab_catalog',
    description: 'List all commands loaded from generated_eab_tools_cli_reference.csv, including their target chip and options.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'prepare_eab_tool_call',
    description: 'Validate EAB_TOOL_PATH, load a command preview, and create a confirmation request.',
    inputSchema: {
      type: 'object',
      properties: {
        EAB_TOOL_PATH: { type: 'string', description: 'Absolute path to eab_tools.exe.' },
        commandName: { type: 'string', description: 'Command name from the CSV, such as bin2c, img_cvt, font, audio, video, flash_prog. Chip-prefixed names like "82x img_cvt" are accepted.' },
        targetChip: { type: 'string', description: 'Optional target chip filter, such as BT82X or Pre-BT82X.' },
        cliArgs: {
          type: 'array',
          items: { type: 'string' },
          description: 'Raw CLI arguments to pass after the command name.',
        },
      },
      required: ['commandName'],
      additionalProperties: false,
    },
  },
  {
    name: 'update_eab_tool_call',
    description:
      'Modify the options of a pending request (add, change, or remove) before execution. ' +
      'Show the updated preview to the user, then run execute_eab_tool_call with confirm=true after approval.',
    inputSchema: {
      type: 'object',
      properties: {
        requestId: { type: 'string', description: 'Request id returned by prepare_eab_tool_call or any eab_* tool.' },
        options: {
          type: 'object',
          description: 'Options to set or overwrite (snake_case keys). Pass null, "" or false to remove a key.',
        },
        remove: {
          type: 'array',
          items: { type: 'string' },
          description: 'Option keys to remove from the pending command.',
        },
        cliArgs: {
          type: 'array',
          items: { type: 'string' },
          description: 'For raw prepare_eab_tool_call requests: replace the raw CLI arguments entirely.',
        },
      },
      required: ['requestId'],
      additionalProperties: false,
    },
  },
  {
    name: 'execute_eab_tool_call',
    description:
      'Final gate: run a previously prepared command only after the user has approved the exact options. ' +
      'Returns awaiting_confirmation when confirm is false so the options can still be reviewed or edited.',
    inputSchema: {
      type: 'object',
      properties: {
        requestId: { type: 'string', description: 'Request id returned by prepare_eab_tool_call or any eab_* tool.' },
        EAB_TOOL_PATH: { type: 'string', description: 'Optional override path to eab_tools.exe.' },
        confirm: { type: 'boolean', description: 'Must be true to allow execution.' },
      },
      required: ['requestId', 'confirm'],
      additionalProperties: false,
    },
  },
];

const naturalLanguageTools: ToolDefinition[] = [
  {
    name: 'ask_eab',
    description:
      'Primary EAB engineering assistant. Ask in natural language what EAB tool or command to use for a task (convert image, build font, compress assets, program flash, disassemble, etc.). Returns matched commands from the catalog with scores, required flags, examples and a suggested next step.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Natural-language question or task description about EAB tools.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'explain_eab_command',
    description: 'Explain a single EAB command: its description, chip generation, every option (flag, type, default, required) and an example invocation.',
    inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Command name, e.g. img_cvt, font, audio, flash_prog, bin2c.' },
        targetChip: { type: 'string', description: 'Optional target chip filter, such as BT82X or Pre-BT82X.' },
      },
      required: ['command'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_relevant_eab_tool',
    description: 'Given a natural-language task, recommend the most relevant EAB command(s) with a reason and an example invocation.',
    inputSchema: {
      type: 'object',
      properties: {
        task: { type: 'string', description: 'Description of the asset conversion / validation task.' },
      },
      required: ['task'],
      additionalProperties: false,
    },
  },
  {
    name: 'suggest_eab_command',
    description: 'Convert a natural-language request into a concrete EAB command suggestion with the recommended MCP tool and the exact invocation to run.',
    inputSchema: {
      type: 'object',
      properties: {
        request: { type: 'string', description: 'Natural-language task, e.g. "Convert this PNG to RGB565 for BT82X".' },
        targetChip: { type: 'string', description: 'Optional chip preference: BT82X or Pre-BT82X.' },
      },
      required: ['request'],
      additionalProperties: false,
    },
  },
];

const allTools: ToolDefinition[] = [...genericTools, ...typedToolDefinitions, ...naturalLanguageTools];

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: allTools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  })),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  logger.append('inbound', name, args ?? {});

  const respond = (payload: unknown, isError = false) => {
    logger.append('outbound', name, payload);
    return {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      ...(isError ? { isError: true } : {}),
    };
  };

  // Generated typed tools (Hướng A): eab_<command>
  if (name.startsWith('eab_')) {
    return respond(await runTypedCommand(name, args));
  }

  switch (name) {
    case 'list_eab_catalog': {
      const entries = catalog.map((entry) => ({
        commandName: entry.commandName,
        targetChip: entry.targetChip,
        chipGen: entry.chipGen ?? null,
        toolName: entry.toolName,
        descriptionShort: entry.descriptionShort,
        arguments: entry.arguments,
      }));

      const payload = {
        serverName: 'EAB MCP server',
        summary: summarizeCatalog(catalog),
        entries,
      };
      return respond(payload);
    }
    case 'prepare_eab_tool_call':
      return respond(await prepareToolCall(args));
    case 'update_eab_tool_call':
      return respond(updateEabToolCall(args));
    case 'execute_eab_tool_call':
      return respond(await executeToolCall(args));
    case 'ask_eab': {
      const payload = (args ?? {}) as { query?: string };
      if (!payload.query?.trim()) {
        return respond({ status: 'invalid_request', message: 'Missing query.' });
      }
      return respond(retrieveAnswer(catalog, payload.query));
    }
    case 'explain_eab_command': {
      const payload = (args ?? {}) as { command?: string; targetChip?: string };
      if (!payload.command?.trim()) {
        return respond({ status: 'invalid_request', message: 'Missing command.' });
      }
      return respond(explainEabCommand(catalog, payload.command, payload.targetChip));
    }
    case 'find_relevant_eab_tool': {
      const payload = (args ?? {}) as { task?: string };
      if (!payload.task?.trim()) {
        return respond({ status: 'invalid_request', message: 'Missing task.' });
      }
      return respond(findRelevantEabTool(catalog, payload.task));
    }
    case 'suggest_eab_command':
      return respond(suggestEabCommand(args));
    default:
      return respond(
        {
          status: 'unknown_tool',
          message: `Unknown tool: ${name}`,
        },
        true,
      );
  }
});

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  logger.append('system', 'fatal', { message });
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
