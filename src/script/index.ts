import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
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
  loadCatalogFromCommands,
  summarizeCatalog,
} from './catalog.js';
import { buildEabToolDefinitions, selectEntryForCommand } from './toolRegistry.js';
import { analyzeIntent, explainEabCommand, findRelevantEabTool, retrieveAnswer, searchCatalog } from './nl.js';
import { loadSpec, msg as specMsg } from './spec.js';
import type { McpSpec } from './spec.js';
import { resolveEabToolPath } from './pathResolver.js';
import type { CatalogEntry, PendingRequest, ResolvedToolPathResult, ToolDefinition, TypedToolsConfig } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = resolve(__dirname, '..');
const defaultSpecPath = resolve(projectRoot, '..', 'EAB_mcp_data.json');

// Spec resolution: env EAB_MCP_SPEC, then --spec <path>, then the default file.
// A brand-new MCP server = a new spec file (plus its own catalog).
function resolveSpecPathArg(): string {
  const envPath = process.env.EAB_MCP_SPEC?.trim();
  if (envPath) {
    return resolve(process.cwd(), envPath);
  }
  const argIndex = process.argv.indexOf('--spec');
  if (argIndex >= 0 && process.argv[argIndex + 1]) {
    return resolve(process.cwd(), process.argv[argIndex + 1]);
  }
  return defaultSpecPath;
}

const specPath = resolveSpecPathArg();
const spec: McpSpec = loadSpec(specPath);
const typedCfg: TypedToolsConfig = spec.typedTools;
const { name: serverName, version: serverVersion } = spec.server;

// Convenience message formatter bound to this spec.
const msg = (key: string, vars?: Record<string, unknown>): string => specMsg(spec, key, vars);

const catalog: CatalogEntry[] = loadCatalogFromCommands(spec.catalog.commands);
const groups = groupCatalogEntries(catalog);
const typedToolDefinitions = typedCfg.enabled ? buildEabToolDefinitions(catalog, typedCfg) : [];

// In-memory store of pending (not-yet-confirmed) tool requests, keyed by requestId.
const pendingRequests = new Map<string, PendingRequest>();

const server = new Server(
  {
    name: serverName,
    version: serverVersion,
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
    message: msg('invalid_tool_path'),
    instructions: resolvedToolPath.instructions,
    discoveredPaths: resolvedToolPath.discoveredPaths,
    requiredSteps: [
      'Search common installation folders for the CLI executable.',
      'If multiple valid executables are found, present them to the user and wait for a selection.',
      'If none are found, ask the user to provide the full path.',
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
      message: msg('missing_commandName'),
    };
  }

  const resolvedToolPath = await resolveEabToolPath(payload.EAB_TOOL_PATH);
  if (resolvedToolPath.status !== 'valid' || !resolvedToolPath.selectedPath) {
    return missingToolPathResponse(resolvedToolPath);
  }

  const entry = findCommandEntry(commandName, payload.targetChip);
  if (!entry) {
    return {
      status: 'unknown_command',
      message: msg('unknown_command', { command: commandName }),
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

  pendingRequests.set(requestId, request);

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
    message: msg('prepare_confirm_message'),
    confirmationPrompt: {
      title: msg('confirm_title'),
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
      message: msg('missing_requestId'),
    };
  }

  const pending = pendingRequests.get(payload.requestId);
  if (!pending) {
    return {
      status: 'unknown_request',
      message: msg('unknown_request', { requestId: payload.requestId }),
    };
  }

  if (!payload.confirm) {
    return {
      status: 'awaiting_confirmation',
      message: msg('awaiting_confirmation'),
      summary: pending.summary,
      cliArgs: pending.cliArgs,
      options: pending.options,
      pendingRequest: pending,
    };
  }

  const resolvedToolPath = await resolveEabToolPath(payload.EAB_TOOL_PATH ?? pending.toolPath);
  if (resolvedToolPath.status !== 'valid' || !resolvedToolPath.selectedPath) {
    return missingToolPathResponse(resolvedToolPath);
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
  pendingRequests.delete(pending.requestId);

  return {
    status: result.exitCode === 0 ? 'completed' : 'failed',
    ...outputPayload,
  };
}

/**
 * Run a generated typed tool (e.g. eab_*). Execution is ALWAYS gated behind a
 * user confirmation: this only builds the command and returns a
 * confirmation_required response with a requestId.
 */
async function runTypedCommand(toolName: string, input: unknown) {
  const payload = (input ?? {}) as Record<string, unknown>;
  const commandName = toolName.slice(typedCfg.prefix.length);

  const entry = selectEntryForCommand(
    groups,
    commandName,
    typeof payload[typedCfg.chipParam] === 'string' ? (payload[typedCfg.chipParam] as string) : undefined,
  );
  if (!entry) {
    return {
      status: 'unknown_command',
      message: msg('unknown_command_group', { command: commandName }),
    };
  }

  const resolvedToolPath = await resolveEabToolPath(
    typeof payload[typedCfg.pathParam] === 'string' ? (payload[typedCfg.pathParam] as string) : undefined,
  );
  if (resolvedToolPath.status !== 'valid' || !resolvedToolPath.selectedPath) {
    return missingToolPathResponse(resolvedToolPath);
  }

  // Everything except the control keys is treated as a typed option.
  const options: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (key === typedCfg.pathParam || key === typedCfg.chipParam) {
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

  pendingRequests.set(requestId, request);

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
    message: msg('typed_confirmation_required'),
    confirmationPrompt: {
      title: msg('confirm_title'),
      body: summary,
      question: msg('confirm_question'),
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
      message: msg('missing_requestId'),
    };
  }

  const pending = pendingRequests.get(payload.requestId);
  if (!pending) {
    return {
      status: 'unknown_request',
      message: msg('unknown_request', { requestId: payload.requestId }),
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
      pending.summary = `${describeEntry(entry)} | preview: ${formatCommandPreview(pending.toolPath ?? 'CLI', displayCommand, cliArgs)}`;
    }
  } else if (Array.isArray(payload.cliArgs)) {
    // Raw prepare request: replace the raw CLI argument list.
    pending.cliArgs = payload.cliArgs;
    pending.summary = `${pending.commandName} ${payload.cliArgs.join(' ')}`.trim();
  }

  pendingRequests.set(pending.requestId, pending);

  return {
    status: 'updated',
    requestId: pending.requestId,
    commandName: pending.commandName,
    summary: pending.summary,
    cliArgs: pending.cliArgs,
    options: pending.options,
    message: msg('updated_message'),
    confirmationPrompt: {
      title: msg('confirm_title'),
      body: pending.summary,
      question: msg('update_confirm_question'),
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
      message: msg('missing_request'),
    };
  }

  const hits = searchCatalog(catalog, request);
  const intent = analyzeIntent(request);

  if (hits.length === 0) {
    return {
      status: 'no_match',
      message: msg('no_match_message', { request }),
      intent,
      tip: msg('no_match_tip'),
    };
  }

  const best = hits[0];
  return {
    status: 'ok',
    request,
    intent,
    suggested_command: best.entry.commandName,
    targetChip: payload.targetChip ?? best.entry.targetChip,
    mcpTool: `${typedCfg.prefix}${best.entry.commandName}`,
    explanation: describeEntry(best.entry),
    example: formatCommandPreview('CLI', `${best.entry.chipGen ? `${best.entry.chipGen} ` : ''}${best.entry.commandName}`, []),
    next_step: `Call ${typedCfg.prefix}${best.entry.commandName} with the required options, or prepare_eab_tool_call with commandName="${best.entry.commandName}".`,
  };
}

// ---------------------------------------------------------------------------
// Tool registry (fully driven by the spec)
// ---------------------------------------------------------------------------
const allTools: ToolDefinition[] = [...spec.tools, ...typedToolDefinitions];

// tool name -> handler id
const toolHandlerMap = new Map<string, string | undefined>();
for (const tool of spec.tools) {
  toolHandlerMap.set(tool.name, tool.handler ?? tool.name);
}
for (const tool of typedToolDefinitions) {
  toolHandlerMap.set(tool.name, typedCfg.handler);
}

type HandlerFn = (args: unknown) => Promise<unknown> | unknown;

const handlers: Record<string, HandlerFn> = {
  list_catalog: () => {
    const entries = catalog.map((entry) => ({
      commandName: entry.commandName,
      targetChip: entry.targetChip,
      chipGen: entry.chipGen ?? null,
      toolName: entry.toolName,
      descriptionShort: entry.descriptionShort,
      arguments: entry.arguments,
    }));

    return {
      serverName,
      skills: spec.skills,
      summary: summarizeCatalog(catalog),
      entries,
    };
  },
  prepare: (args) => prepareToolCall(args),
  update: (args) => updateEabToolCall(args),
  execute: (args) => executeToolCall(args),
  ask: (args) => {
    const payload = (args ?? {}) as { query?: string };
    if (!payload.query?.trim()) {
      return { status: 'invalid_request', message: msg('missing_query') };
    }
    return retrieveAnswer(catalog, payload.query, spec.messages);
  },
  explain: (args) => {
    const payload = (args ?? {}) as { command?: string; targetChip?: string };
    if (!payload.command?.trim()) {
      return { status: 'invalid_request', message: msg('missing_command_arg') };
    }
    return explainEabCommand(catalog, payload.command, payload.targetChip, spec.messages);
  },
  find_relevant: (args) => {
    const payload = (args ?? {}) as { task?: string };
    if (!payload.task?.trim()) {
      return { status: 'invalid_request', message: msg('missing_task') };
    }
    return findRelevantEabTool(catalog, payload.task, spec.messages);
  },
  suggest: (args) => suggestEabCommand(args),
};

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: allTools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  })),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  const respond = (payload: unknown, isError = false) => {
    return {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      ...(isError ? { isError: true } : {}),
    };
  };

  const handlerId = toolHandlerMap.get(name);

  // Typed per-command tools: generated from the catalog.
  if (handlerId === typedCfg.handler) {
    return respond(await runTypedCommand(name, args));
  }

  if (handlerId && handlers[handlerId]) {
    return respond(await handlers[handlerId](args));
  }

  return respond(
    {
      status: 'unknown_tool',
      message: msg('unknown_tool', { name }),
    },
    true,
  );
});

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
