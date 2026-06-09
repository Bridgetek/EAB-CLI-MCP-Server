import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { describeEntry, findCatalogEntry, formatCommandPreview, getRequiredFlags, loadCatalog, summarizeCatalog } from './catalog.js';
import { MessageLogger } from './messages.js';
import { resolveEabToolPath } from './pathResolver.js';
import type { CatalogEntry, PendingRequest } from './types.js';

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
logger.append('system', 'startup', {
  serverName: 'EAB MCP server',
  csvPath,
  catalogSummary: summarizeCatalog(catalog),
});

const server = new Server(
  {
    name: 'EAB MCP server',
    version: '1.0.0',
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

function buildExecutionResult(args: { commandName: string; toolPath: string; cliArgs: string[]; catalogEntry?: CatalogEntry }): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const { commandName, toolPath, cliArgs } = args;
  return new Promise((resolvePromise) => {
    const child = spawn(toolPath, [commandName, ...cliArgs], {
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
      message: 'Execution is blocked until the user confirms the exact options.',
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

  const result = await buildExecutionResult({
    commandName: pending.commandName,
    toolPath: resolvedToolPath.selectedPath,
    cliArgs: pending.cliArgs,
    catalogEntry: pending.catalogEntry,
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

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'list_eab_catalog',
      description: 'List all commands loaded from generated_eab_tools_cli_reference.csv.',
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
          commandName: { type: 'string', description: 'Command name from the CSV, such as bin2c or 82xfont.' },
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
      name: 'execute_eab_tool_call',
      description: 'Execute a previously prepared command after user confirmation.',
      inputSchema: {
        type: 'object',
        properties: {
          requestId: { type: 'string', description: 'Request id returned by prepare_eab_tool_call.' },
          EAB_TOOL_PATH: { type: 'string', description: 'Optional override path to eab_tools.exe.' },
          confirm: { type: 'boolean', description: 'Must be true to allow execution.' },
        },
        required: ['requestId', 'confirm'],
        additionalProperties: false,
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  logger.append('inbound', name, args ?? {});

  if (name === 'list_eab_catalog') {
    const entries = catalog.map((entry) => ({
      commandName: entry.commandName,
      targetChip: entry.targetChip,
      toolName: entry.toolName,
      descriptionShort: entry.descriptionShort,
      arguments: entry.arguments,
    }));

    const payload = {
      serverName: 'EAB MCP server',
      summary: summarizeCatalog(catalog),
      entries,
    };
    logger.append('outbound', name, payload);
    return {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    };
  }

  if (name === 'prepare_eab_tool_call') {
    const payload = await prepareToolCall(args);
    logger.append('outbound', name, payload);
    return {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    };
  }

  if (name === 'execute_eab_tool_call') {
    const payload = await executeToolCall(args);
    logger.append('outbound', name, payload);
    return {
      content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    };
  }

  const payload = {
    status: 'unknown_tool',
    message: `Unknown tool: ${name}`,
  };
  logger.append('outbound', name, payload);
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    isError: true,
  };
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
