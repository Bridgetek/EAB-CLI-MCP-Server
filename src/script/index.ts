import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  CreateMessageRequestSchema,
  CreateMessageResultSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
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
import { describeDiscoveredEabTools, detectEabCliFlavor, discoverEabToolPaths, resolveEabToolPath } from './pathResolver.js';
import type { EabCliFlavor } from './pathResolver.js';
import {
  EAB_CLI_REPO,
  EAB_CLI_REPO_URL,
  checkEabInstallation,
  getEabCliInstallDir,
  getInstalledEabCli,
  installEabCli,
} from './eabInstaller.js';
import type { CatalogEntry, PendingRequest, ResolvedToolPathResult, ToolDefinition, TypedToolsConfig } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Locate the spec directory by walking up from the compiled bundle directory, so
 * the same engine works from any distribution layout:
 *   - repo  : src/dist            ->  <repo>/EAB_mcp_data.json
 *   - vsix  : server/dist         ->  <extension>/server/EAB_mcp_data.json
 *   - npm   : dist                ->  <package>/EAB_mcp_data.json
 */
function findSpecDirectory(): string {
  let dir = __dirname;
  for (let depth = 0; depth < 6; depth += 1) {
    if (existsSync(resolve(dir, 'EAB_mcp_data.json'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }
  return resolve(__dirname, '..', '..');
}

const specDirectory = findSpecDirectory();
const defaultSpecPath = resolve(specDirectory, 'EAB_mcp_data.json');

/** Every EAB_mcp_data*.json in the spec directory (one per supported EAB version). */
function findSpecCandidates(): string[] {
  try {
    return readdirSync(specDirectory)
      .filter((name) => /^EAB_mcp_data.*\.json$/i.test(name))
      .map((name) => resolve(specDirectory, name))
      .sort();
  } catch {
    return [defaultSpecPath];
  }
}

/** Classify a spec by the chip tokens used in its catalog. */
function specFlavor(specPath: string): EabCliFlavor {
  try {
    const parsed = JSON.parse(readFileSync(specPath, 'utf8')) as McpSpec;
    const tokens = new Set(
      (parsed.catalog?.commands ?? [])
        .map((command) => command.chipGen?.toLowerCase())
        .filter((token): token is string => Boolean(token)),
    );
    if (['bt82x', 'bt81x', 'bt88x', 'ft81x', 'ft80x'].some((token) => tokens.has(token))) {
      return 'eab46';
    }
    if (['82x', 'pre82x'].some((token) => tokens.has(token))) {
      return 'legacy';
    }
  } catch {
    // Unreadable spec — treat as unknown.
  }
  return 'unknown';
}

/**
 * Pick the spec that matches the installed eab_tools.exe.
 *
 * Resolution order:
 *   1. EAB_MCP_SPEC env var / --spec <path>  — explicit, never auto-switched.
 *   2. The CLI flavour detected from the resolved eab_tools.exe (--help tokens).
 *   3. The legacy spec (EAB_mcp_data.json) as the safe default.
 */
function resolveSpecPathArg(): { specPath: string; flavor: EabCliFlavor; reason: string } {
  const envPath = process.env.EAB_MCP_SPEC?.trim();
  if (envPath) {
    const explicit = resolve(process.cwd(), envPath);
    return { specPath: explicit, flavor: specFlavor(explicit), reason: 'EAB_MCP_SPEC' };
  }
  const argIndex = process.argv.indexOf('--spec');
  if (argIndex >= 0 && process.argv[argIndex + 1]) {
    const explicit = resolve(process.cwd(), process.argv[argIndex + 1]);
    return { specPath: explicit, flavor: specFlavor(explicit), reason: '--spec' };
  }

  const candidates = findSpecCandidates();
  const toolPath = process.env.EAB_TOOLS_PATH?.trim() || getInstalledEabCli().toolPath;
  const detected = toolPath ? detectEabCliFlavor(toolPath) : 'unknown';

  if (detected !== 'unknown') {
    const match = candidates.find((candidate) => specFlavor(candidate) === detected);
    if (match) {
      return { specPath: match, flavor: detected, reason: `detected ${detected} CLI` };
    }
  }

  return { specPath: defaultSpecPath, flavor: specFlavor(defaultSpecPath), reason: 'default' };
}
let specSelection = resolveSpecPathArg();
let specPath = specSelection.specPath;
let spec: McpSpec = loadSpec(specPath);
let typedCfg: TypedToolsConfig = spec.typedTools;
let serverName = spec.server.name;
let serverVersion = spec.server.version;

// Convenience message formatter bound to this spec.
const msg = (key: string, vars?: Record<string, unknown>): string => specMsg(spec, key, vars);

let catalog: CatalogEntry[] = loadCatalogFromCommands(spec.catalog.commands);
let groups = groupCatalogEntries(catalog);
let typedToolDefinitions = typedCfg.enabled ? buildEabToolDefinitions(catalog, typedCfg) : [];

// In-memory store of pending (not-yet-confirmed) tool requests, keyed by requestId.
const pendingRequests = new Map<string, PendingRequest>();

// Handler registrations are collected and applied to EVERY Server instance, so a
// single process can serve multiple transports (stdio, streamable HTTP, or both)
// — each transport gets its own Server instance sharing the same handlers/state.
const handlerRegistrations: Array<(srv: Server) => void> = [];
/** Extract the MCP method name ('tools/list', 'tools/call', ...) from a schema. */
function requestMethodName(schema: unknown): string {
  const s = schema as { shape?: { method?: { value?: unknown } | string }; method?: unknown };
  const shapeMethod = s.shape?.method;
  if (typeof shapeMethod === 'string') {
    return shapeMethod;
  }
  const value = (shapeMethod as { value?: unknown } | undefined)?.value;
  if (typeof value === 'string') {
    return value;
  }
  if (typeof s.method === 'string') {
    return s.method;
  }
  return 'request';
}
function registerHandler(
  schema: Parameters<Server['setRequestHandler']>[0],
  handler: Parameters<Server['setRequestHandler']>[1],
): void {
  const method = requestMethodName(schema);
  handlerRegistrations.push((srv) => {
    // Wrap the handler to log every incoming request method (tools/list,
    // tools/call, resources/*, prompts/*) on stderr — visible in the
    // "EAB MCP HTTP Server" / terminal output regardless of transport.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    srv.setRequestHandler(schema as any, (async (request: any) => {
      process.stderr.write(`[mcp] method=${method}\n`);
      return (handler as any)(request);
    }) as any);
  });
}
/** Most recently created Server instance — used by the sampling tool to send
 * `sampling/createMessage` requests back to the connected client. */
let activeServer: Server | null = null;

function createEabServer(): Server {
  const srv = new Server(
    {
      name: serverName,
      version: serverVersion,
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
      // Server Instructions: returned on initialize so the client feeds them to
      // the model. Steers the model to route any request mentioning eab / EVE /
      // Bridgetek through the `eab` tool first, and to always confirm before
      // executing asset-changing commands.
      instructions:
        spec.server.instructions ??
        'Bridgetek Eve Asset Builder (EAB) MCP server. For any request mentioning "eab", "EVE" or "Bridgetek", use the `eab` tool first. Read eab://catalog for the full command list.',
    },
  );
  activeServer = srv;
  for (const register of handlerRegistrations) {
    register(srv);
  }
  return srv;
}

function findCommandEntry(commandName: string, targetChip?: string): CatalogEntry | undefined {
  return findCatalogEntry(catalog, commandName, targetChip, typedCfg.chipTokens);
}

/**
 * Resolve the chip token to put on the CLI for a request. When the caller asked
 * for a token (e.g. "ft80x") we keep it verbatim — several tokens can select the
 * same command family (bt81x / bt88x / ft81x / ft80x). Otherwise fall back to the
 * catalog entry's default token.
 */
function resolveChipToken(entry: CatalogEntry, requested?: string): string | undefined {
  const token = requested?.trim();
  return token && token.length > 0 ? token : entry.chipGen;
}

/** Render the "chip command" part of a preview, e.g. "bt82x img_cvt". */
function displayCommandFor(entry: CatalogEntry, chipToken?: string): string {
  const chip = chipToken ?? entry.chipGen;
  return `${chip ? `${chip} ` : ''}${entry.commandName}`;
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

  return `${describeEntry(entry)} | preview: ${commandName} ${cliArgs.join(' ')}`.trim();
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
    install: {
      repository: EAB_CLI_REPO_URL,
      installDir: getEabCliInstallDir(),
      note: `EAB is not installed on this PC. Call check_eab_installation, then install_eab_cli with confirm=true to download EAB from ${EAB_CLI_REPO}.`,
    },
    requiredSteps: [
      'Search common installation folders for the CLI executable.',
      'If multiple valid executables are found, present them to the user and wait for a selection.',
      `If none are found, offer to download EAB from ${EAB_CLI_REPO_URL} (install_eab_cli with confirm=true).`,
      'If the download is not possible, ask the user to provide the full path.',
    ],
  };
}

/**
 * Missing-path response that also lists each discovered eab_tools.exe with its
 * version and CLI flavour, so the caller can pick one (and the server can then
 * switch to the matching spec) instead of guessing.
 */
async function missingToolPathResponseWithVersions(resolvedToolPath: ResolvedToolPathResult) {
  const base = missingToolPathResponse(resolvedToolPath);
  if (resolvedToolPath.status !== 'choose_eab_tool_path') {
    return base;
  }
  const candidates = await describeDiscoveredEabTools();
  return {
    ...base,
    message:
      'Multiple eab_tools.exe installations were found. Pick one and pass it as EAB_TOOL_PATH; ' +
      'the server switches to the matching spec automatically.',
    candidates,
    requiredSteps: [
      'Present the candidates (path, version, CLI flavour) to the user and wait for a selection.',
      'Call the same tool again with EAB_TOOL_PATH set to the chosen path.',
      'If none of them is wanted, offer install_eab_cli to download the latest EAB from ' + EAB_CLI_REPO_URL + '.',
    ],
  };
}

/**
 * Warn when the resolved eab_tools.exe speaks a different CLI flavour than the
 * loaded spec and the spec could not be switched automatically. The command
 * would fail with "Tool '<token>' not found", so the caller should point the
 * user at the matching spec (EAB_MCP_SPEC / --spec).
 */
function cliFlavorWarning(toolPath: string): Record<string, unknown> | undefined {
  return alignSpecWithCli(toolPath);
}

async function prepareToolCall(input: unknown) {
  const payload = (input ?? {}) as {
    EAB_TOOL_PATH?: string;
    commandName?: string;
    targetChip?: string;
    chipGen?: string;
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
    return missingToolPathResponseWithVersions(resolvedToolPath);
  }

  // Follow the selected CLI's flavour before resolving the command.
  const flavorWarning = alignSpecWithCli(resolvedToolPath.selectedPath);

  const entry = findCommandEntry(commandName, payload.chipGen ?? payload.targetChip);
  if (!entry) {
    return {
      status: 'unknown_command',
      message: msg('unknown_command', { command: commandName }),
      availableCommands: Array.from(new Set(catalog.map((item) => `${item.commandName} (${item.targetChip})`))).sort(),
      ...(flavorWarning ? { cliVersionWarning: flavorWarning } : {}),
    };
  }

  const chipToken = resolveChipToken(entry, payload.chipGen);
  const cliArgs = payload.cliArgs ?? [];
  const missingRequiredFlags = hasRequiredFlags(entry, cliArgs);
  const requestId = randomUUID();
  const request: PendingRequest = {
    requestId,
    timestamp: new Date().toISOString(),
    commandName: entry.commandName,
    toolPath: resolvedToolPath.selectedPath,
    cliArgs,
    chipGen: chipToken,
    summary: summarizeRequest(entry, displayCommandFor(entry, chipToken), cliArgs),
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
    chipGen: chipToken ?? null,
    summary: request.summary,
    cliArgs,
    missingRequiredFlags,
    catalogEntry: entry,
    message: msg('prepare_confirm_message'),
    confirmationPrompt: {
      title: msg('confirm_title'),
      body: request.summary,
    },
    ...(flavorWarning ? { cliVersionWarning: flavorWarning } : {}),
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
    return missingToolPathResponseWithVersions(resolvedToolPath);
  }

  // The CLI may have changed since prepare (e.g. EAB was just installed or the
  // user switched versions). Re-align the spec and rebuild the argv from the
  // pending options so the chip token matches the executable that will run.
  const flavorWarning = alignSpecWithCli(resolvedToolPath.selectedPath);
  let entry = pending.catalogEntry;
  let chipGen = pending.chipGen;
  let cliArgs = pending.cliArgs;

  if (entry && pending.options) {
    const realigned = selectEntryForCommand(groups, entry.commandName, chipGen, typedCfg);
    if (realigned) {
      entry = realigned;
      chipGen = resolveChipToken(realigned, chipGen);
      cliArgs = buildCliArgs(realigned, pending.options).cliArgs;
    }
  }

  const argv = entry
    ? buildCommandArgv(entry, cliArgs, chipGen)
    : [...(chipGen ? [chipGen] : []), pending.commandName, ...cliArgs];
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
    ...(flavorWarning ? { cliVersionWarning: flavorWarning } : {}),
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

  const resolvedToolPath = await resolveEabToolPath(
    typeof payload[typedCfg.pathParam] === 'string' ? (payload[typedCfg.pathParam] as string) : undefined,
  );
  if (resolvedToolPath.status !== 'valid' || !resolvedToolPath.selectedPath) {
    return missingToolPathResponseWithVersions(resolvedToolPath);
  }

  // Follow the CLI the user actually selected: if it speaks another flavour,
  // switch to the matching spec before resolving the command and its options.
  const flavorWarning = alignSpecWithCli(resolvedToolPath.selectedPath);

  const entry = selectEntryForCommand(
    groups,
    commandName,
    typeof payload[typedCfg.chipParam] === 'string' ? (payload[typedCfg.chipParam] as string) : undefined,
    typedCfg,
  );
  if (!entry) {
    return {
      status: 'unknown_command',
      message: msg('unknown_command_group', { command: commandName }),
      ...(flavorWarning ? { cliVersionWarning: flavorWarning } : {}),
    };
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
  const requestedChip = typeof payload[typedCfg.chipParam] === 'string' ? (payload[typedCfg.chipParam] as string) : undefined;
  const chipToken = resolveChipToken(entry, requestedChip);
  const summary = `${describeEntry(entry)} | preview: ${formatCommandPreview(resolvedToolPath.selectedPath, displayCommandFor(entry, chipToken), cliArgs)}`;

  const requestId = randomUUID();
  const request: PendingRequest = {
    requestId,
    timestamp: new Date().toISOString(),
    commandName: entry.commandName,
    toolPath: resolvedToolPath.selectedPath,
    cliArgs,
    options,
    chipGen: chipToken,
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
    chipGen: chipToken ?? null,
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
    ...(flavorWarning ? { cliVersionWarning: flavorWarning } : {}),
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
      pending.summary = `${describeEntry(entry)} | preview: ${formatCommandPreview(pending.toolPath ?? 'CLI', displayCommandFor(entry, pending.chipGen), cliArgs)}`;
    }
  } else if (Array.isArray(payload.cliArgs)) {
    // Raw prepare request: replace the raw CLI argument list.
    pending.cliArgs = payload.cliArgs;
    const chipPrefix = pending.chipGen ? `${pending.chipGen} ` : '';
    pending.summary = `${chipPrefix}${pending.commandName} ${payload.cliArgs.join(' ')}`.trim();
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
    chipGen: best.entry.chipGen ?? null,
    mcpTool: `${typedCfg.prefix}${best.entry.commandName}`,
    explanation: describeEntry(best.entry),
    example: formatCommandPreview('CLI', displayCommandFor(best.entry), []),
    next_step: `Call ${typedCfg.prefix}${best.entry.commandName} with the required options, or prepare_eab_tool_call with commandName="${best.entry.commandName}".`,
  };
}

// ---------------------------------------------------------------------------
// Tool registry (fully driven by the spec)
// ---------------------------------------------------------------------------
let allTools: ToolDefinition[] = [...spec.tools, ...typedToolDefinitions];

// tool name -> handler id
let toolHandlerMap = new Map<string, string | undefined>();
for (const tool of spec.tools) {
  toolHandlerMap.set(tool.name, tool.handler ?? tool.name);
}
for (const tool of typedToolDefinitions) {
  toolHandlerMap.set(tool.name, typedCfg.handler);
}

/**
 * Reload the spec (and everything derived from it) so the server can follow the
 * eab_tools.exe the user actually selected. Called when a request resolves to a
 * CLI whose flavour differs from the loaded spec — e.g. right after
 * install_eab_cli downloaded a newer EAB, or when the user points at another
 * installed version.
 *
 * Returns the new selection, or undefined when the spec could not be switched
 * (explicit EAB_MCP_SPEC / --spec, or no spec matches the detected flavour).
 */
function reloadSpecForFlavor(flavor: EabCliFlavor): { specPath: string; flavor: EabCliFlavor; reason: string } | undefined {
  if (flavor === 'unknown' || flavor === specSelection.flavor) {
    return undefined;
  }
  // An explicit spec is a deliberate user choice — never override it.
  if (specSelection.reason === 'EAB_MCP_SPEC' || specSelection.reason === '--spec') {
    return undefined;
  }
  const match = findSpecCandidates().find((candidate) => specFlavor(candidate) === flavor);
  if (!match) {
    return undefined;
  }

  const nextSpec = loadSpec(match);
  const nextTypedCfg = nextSpec.typedTools;
  const nextCatalog = loadCatalogFromCommands(nextSpec.catalog.commands);
  const nextTypedTools = nextTypedCfg.enabled ? buildEabToolDefinitions(nextCatalog, nextTypedCfg) : [];

  spec = nextSpec;
  typedCfg = nextTypedCfg;
  serverName = nextSpec.server.name;
  serverVersion = nextSpec.server.version;
  catalog = nextCatalog;
  groups = groupCatalogEntries(nextCatalog);
  typedToolDefinitions = nextTypedTools;
  allTools = [...nextSpec.tools, ...nextTypedTools];

  const nextHandlerMap = new Map<string, string | undefined>();
  for (const tool of nextSpec.tools) {
    nextHandlerMap.set(tool.name, tool.handler ?? tool.name);
  }
  for (const tool of nextTypedTools) {
    nextHandlerMap.set(tool.name, nextTypedCfg.handler);
  }
  toolHandlerMap = nextHandlerMap;

  specPath = match;
  specSelection = { specPath: match, flavor, reason: `switched to ${flavor} CLI` };
  return specSelection;
}

/**
 * Make the loaded spec match the CLI at `toolPath`. Returns a warning when the
 * CLI flavour cannot be followed (explicit spec, or no matching spec file).
 */
function alignSpecWithCli(toolPath: string): Record<string, unknown> | undefined {
  const detected = detectEabCliFlavor(toolPath);
  if (detected === 'unknown' || detected === specSelection.flavor) {
    return undefined;
  }
  if (reloadSpecForFlavor(detected)) {
    return undefined;
  }
  const expected = detected === 'eab46' ? 'EAB_mcp_data_for_EAB4.6.0.json' : 'EAB_mcp_data.json';
  return {
    detectedCli: detected,
    loadedSpec: specPath,
    loadedSpecFlavor: specSelection.flavor,
    message:
      `The eab_tools.exe at "${toolPath}" speaks the ${detected} CLI, but this server loaded the ` +
      `${specSelection.flavor} spec (${specPath}). Chip tokens will not match.`,
    fix: `Restart the server with EAB_MCP_SPEC pointing at ${expected}, or set EAB_TOOLS_PATH to a matching eab_tools.exe.`,
  };
}

// ---------------------------------------------------------------------------
// Workflows + skill definitions (MCP features).
// The installed SDK (1.29.0, protocol 2025-11-25) has no native workflow/* or
// skills/* protocol methods yet, so they are exposed as structured definitions
// surfaced through tools (list_eab_workflows / list_eab_skills), resources
// (eab://workflows, eab://skills/<slug>) and prompts (eab-workflow-*).
// ---------------------------------------------------------------------------

interface WorkflowStep {
  tool: string;
  action: string;
  note?: string;
}

interface WorkflowDefinition {
  name: string;
  title: string;
  description: string;
  steps: WorkflowStep[];
}

const workflowDefinitions: WorkflowDefinition[] = [
  {
    name: 'eab-workflow-install-eab',
    title: 'Install / update EAB',
    description: 'Download EAB from Bridgetek/EAB-CLI when eab_tools.exe is missing or outdated.',
    steps: [
      { tool: 'check_eab_installation', action: 'Report the local EAB install and the latest Bridgetek/EAB-CLI build.', note: 'Also lists every discovered eab_tools.exe.' },
      { tool: 'install_eab_cli', action: 'Get the install plan (no confirm flag).', note: 'Nothing is downloaded yet.' },
      { tool: 'install_eab_cli', action: 'Download and unpack EAB after the user approves.', note: 'confirm=true is mandatory.' },
      { tool: 'eab', action: 'Continue with the original asset task once eab_tools.exe is available.', note: 'The new install is auto-discovered.' },
    ],
  },
  {
    name: 'eab-workflow-convert-asset',
    title: 'Asset conversion pipeline',
    description: 'Convert an image / font / audio / video / animation asset with EAB.',
    steps: [
      { tool: 'eab', action: 'Describe the source asset and target format to find the right command.', note: 'e.g. "Convert photo.png to RGB565 for BT82X".' },
      { tool: 'eab_<command>', action: 'Call the typed command with the required options (chip_gen, input, output).', note: 'Returns a preview + requestId — nothing runs yet.' },
      { tool: 'update_eab_tool_call', action: 'Adjust any option before running (optional).', note: 'Pass the requestId and the options to change.' },
      { tool: 'execute_eab_tool_call', action: 'Run the command after the user approves.', note: 'confirm=true is mandatory.' },
    ],
  },
  {
    name: 'eab-workflow-program-flash',
    title: 'Flash programming pipeline',
    description: 'Build a flash image and program / verify SPI flash (destructive — needs explicit approval).',
    steps: [
      { tool: 'eab', action: 'Ask which flash command to use for the target chip.', note: 'e.g. "Program SPI flash for BT82X".' },
      { tool: 'eab_flash_gen / eab_flash_prog', action: 'Prepare the command: build the image, then program / verify.', note: 'Flash programming is destructive.' },
      { tool: 'execute_eab_tool_call', action: 'Run each step only after explicit user confirmation.', note: 'Never auto-run flash steps.' },
    ],
  },
  {
    name: 'eab-workflow-validate-asset',
    title: 'Validation / inspection pipeline',
    description: 'Validate an image or font, or disassemble a display list.',
    steps: [
      { tool: 'eab', action: 'Ask which validation command matches the asset.', note: 'e.g. "Validate this font file".' },
      { tool: 'eab_font_info / eab_img / eab_disasm', action: 'Prepare the validation command with the asset path.', note: 'Validations are read-only.' },
      { tool: 'execute_eab_tool_call', action: 'Run after the user approves the options.', note: 'confirm=true.' },
    ],
  },
];

/** Slugify a skill name for use in a resource URI, e.g. "EAB tool routing" -> "eab-tool-routing". */
function skillSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Extract readable text from a sampling result content block. */
function samplingText(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content.map(samplingText).filter(Boolean).join('\n');
  }
  if (content && typeof content === 'object' && 'text' in content) {
    return String((content as { text: unknown }).text ?? '');
  }
  return JSON.stringify(content);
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
    return explainEabCommand(catalog, payload.command, payload.targetChip, spec.messages, typedCfg.chipTokens);
  },
  find_relevant: (args) => {
    const payload = (args ?? {}) as { task?: string };
    if (!payload.task?.trim()) {
      return { status: 'invalid_request', message: msg('missing_task') };
    }
    return findRelevantEabTool(catalog, payload.task, spec.messages);
  },
  suggest: (args) => suggestEabCommand(args),
  // MCP sampling: request the connected client to generate a message via its LLM.
  sample: async (args) => {
    const payload = (args ?? {}) as { query?: string };
    const srv = activeServer;
    if (!srv) {
      return { status: 'unavailable', message: 'No active MCP session to sample from.' };
    }
    const clientCaps = srv.getClientCapabilities?.();
    if (!clientCaps?.sampling) {
      return {
        status: 'unsupported',
        message: 'The connected MCP client does not support sampling (sampling/createMessage), so no model output could be requested.',
      };
    }
    const query = payload.query?.trim();
    if (!query) {
      return { status: 'invalid_request', message: msg('missing_query') };
    }
    try {
      const result = await srv.request(
        {
          method: 'sampling/createMessage',
          params: {
            messages: [{ role: 'user', content: { type: 'text', text: query } }],
            systemPrompt: spec.server.instructions,
            maxTokens: 500,
            temperature: 0.2,
            includeContext: 'none',
          },
        },
        CreateMessageResultSchema,
      );
      return {
        status: 'ok',
        query,
        model: result.model,
        stopReason: result.stopReason ?? null,
        text: samplingText(result.content),
      };
    } catch (err) {
      return { status: 'failed', message: err instanceof Error ? err.message : String(err) };
    }
  },
  list_workflows: () => ({
    status: 'ok',
    count: workflowDefinitions.length,
    workflows: workflowDefinitions.map((workflow) => ({
      name: workflow.name,
      title: workflow.title,
      description: workflow.description,
      steps: workflow.steps,
    })),
    note: 'Workflows are also available as the eab://workflows resource and as eab-workflow-* prompt templates.',
  }),
  list_skills: () => ({
    status: 'ok',
    count: spec.skills.length,
    skills: spec.skills.map((skill) => ({
      name: skill.name,
      description: skill.description ?? '',
      uri: `eab://skills/${skillSlug(skill.name)}`,
    })),
    note: 'For any request mentioning eab / EVE / Bridgetek you MUST use the `eab` tool first. Skills are also exposed as eab://skills/<slug> resources.',
  }),
  check_installation: async (args) => {
    const payload = (args ?? {}) as {
      installDir?: string;
      ref?: string;
      token?: string;
      checkRemote?: boolean;
    };
    const candidates = await describeDiscoveredEabTools();
    const discoveredPaths = candidates.map((candidate) => candidate.path);
    const installed = getInstalledEabCli(payload.installDir?.trim() || undefined);
    const result = await checkEabInstallation({
      installDir: payload.installDir,
      ref: payload.ref,
      token: payload.token,
      checkRemote: payload.checkRemote,
      discoveredPaths,
    });
    return {
      ...result,
      repository: EAB_CLI_REPO_URL,
      autoInstalled: installed.installed,
      // A discovered install outside the auto-install folder still counts as installed.
      installedAnywhere: discoveredPaths.length > 0,
      discoveredPaths,
      candidates,
      activeSpec: specPath,
      activeSpecFlavor: specSelection.flavor,
      note:
        'Pass a candidate path as EAB_TOOL_PATH to use it; the server switches to the matching spec automatically. ' +
        'Set EAB_TOOLS_PATH to make one the default.',
    };
  },
  install: async (args) => {
    const payload = (args ?? {}) as {
      confirm?: boolean;
      force?: boolean;
      installDir?: string;
      ref?: string;
      token?: string;
    };
    const result = await installEabCli({
      confirm: payload.confirm === true,
      force: payload.force === true,
      installDir: payload.installDir,
      ref: payload.ref,
      token: payload.token,
    });

    // Follow the freshly installed build immediately so the next eab_* call
    // already uses the matching spec (no server restart needed).
    const specSwitch =
      result.status === 'installed' && result.toolPath ? alignSpecWithCli(result.toolPath) : undefined;

    return {
      ...result,
      repository: EAB_CLI_REPO_URL,
      ...(result.status === 'installed'
        ? {
            activeSpec: specPath,
            activeSpecFlavor: specSelection.flavor,
            specSwitched: specSelection.reason.startsWith('switched to'),
          }
        : {}),
      ...(specSwitch ? { cliVersionWarning: specSwitch } : {}),
      ...(result.status === 'confirmation_required'
        ? {
            confirmationPrompt: {
              title: 'Download and install EAB',
              body: `Download EAB from ${EAB_CLI_REPO_URL} into ${result.installDir}?`,
              question: 'Approve the download, then call install_eab_cli again with confirm=true.',
            },
          }
        : {}),
    };
  },
};

registerHandler(ListToolsRequestSchema, async () => ({
  tools: allTools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  })),
}));

registerHandler(CallToolRequestSchema, async (request) => {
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

// ---------------------------------------------------------------------------
// Resources (MCP protocol): expose the spec + command catalog as read-only
// resources so agents can discover commands without guessing.
// ---------------------------------------------------------------------------

/** JSON-serializable snapshot of the catalog for resource exposure. */
function catalogResourcePayload(): unknown {
  return {
    serverName,
    serverVersion,
    summary: summarizeCatalog(catalog),
    skills: spec.skills,
    commands: catalog.map((entry) => ({
      commandName: entry.commandName,
      targetChip: entry.targetChip,
      chipGen: entry.chipGen ?? null,
      toolName: entry.toolName,
      descriptionShort: entry.descriptionShort,
      arguments: entry.arguments,
    })),
  };
}

// One resource per skill definition (Skill Definition integration):
// eab://skills/<slug> resolves to that skill's full definition.
// Built lazily so the list follows the active spec after a version switch.
function skillResourceDefinitions() {
  return spec.skills.map((skill) => ({
    uri: `eab://skills/${skillSlug(skill.name)}`,
    name: `Skill: ${skill.name}`,
    description: skill.description ?? `Skill definition for ${skill.name}.`,
    mimeType: 'application/json',
    body: () => ({
      ...skill,
      usage: `Follow eab://instructions and route any EAB / EVE / Bridgetek request through the \`eab\` tool first.`,
    }),
  }));
}

// Built lazily so the resource list follows the active spec after a version switch.
function resourceDefinitions() {
  return [
    {
      uri: 'eab://catalog',
      name: 'EAB command catalog',
      description: 'Full catalog of every EAB command and its arguments.',
      mimeType: 'application/json',
      body: () => catalogResourcePayload(),
    },
    {
      uri: 'eab://skills',
      name: 'EAB engineering skills',
      description: 'Capabilities / skills the EAB server supports (see eab://skills/<slug> for each definition).',
      mimeType: 'application/json',
      body: () => ({ skills: spec.skills }),
    },
    {
      uri: 'eab://server',
      name: 'EAB server info',
      description: 'Server identity, version, spec path and detected CLI flavour.',
      mimeType: 'application/json',
      body: () => ({
        serverName,
        serverVersion,
        specPath,
        specFlavor: specSelection.flavor,
        specReason: specSelection.reason,
        availableSpecs: findSpecCandidates(),
      }),
    },
    {
      uri: 'eab://install',
      name: 'EAB installation',
      description: 'Where EAB is installed, how to download it from Bridgetek/EAB-CLI, and the current install state.',
      mimeType: 'application/json',
      body: () => {
        const installed = getInstalledEabCli();
        return {
          repository: EAB_CLI_REPO_URL,
          installDir: getEabCliInstallDir(),
          installed: installed.installed,
          toolPath: installed.toolPath ?? null,
          version: installed.version ?? null,
          commit: installed.commit ?? null,
          installedAt: installed.installedAt ?? null,
          tools: {
            check: 'check_eab_installation — report local install + latest Bridgetek/EAB-CLI build',
            install: 'install_eab_cli — download/update EAB (confirm=true required)',
          },
          environment: {
            EAB_CLI_INSTALL_DIR: 'Override the install directory (default %LOCALAPPDATA%\\EAB-CLI).',
            EAB_GITHUB_TOKEN: 'GitHub token for the private Bridgetek/EAB-CLI repository (falls back to GITHUB_TOKEN / GH_TOKEN / `gh auth token`).',
          },
        };
      },
    },
    {
      uri: 'eab://instructions',
      name: 'EAB server instructions',
      description: 'Server Instructions returned on initialize — mandatory tool-routing guidance for the model.',
      mimeType: 'text/plain',
      body: () => spec.server.instructions ?? 'EAB MCP server instructions.',
    },
    {
      uri: 'eab://tools',
      name: 'EAB MCP tools',
      description: 'Every MCP tool exposed by this server with its JSON schema.',
      mimeType: 'application/json',
      body: () => ({
        tools: allTools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          handler: tool.handler ?? null,
        })),
      }),
    },
    {
      uri: 'eab://prompts',
      name: 'EAB prompt templates',
      description: 'Reusable MCP prompt templates (list, convert, compress, validate, workflows, sampling).',
      mimeType: 'application/json',
      body: () => ({
        prompts: promptDefinitions.map((prompt) => ({
          name: prompt.name,
          description: prompt.description,
          arguments: prompt.args,
        })),
      }),
    },
    {
      uri: 'eab://workflows',
      name: 'EAB workflows',
      description: 'Built-in multi-step EAB workflows with ordered steps and required tools.',
      mimeType: 'application/json',
      body: () => ({ workflows: workflowDefinitions }),
    },
    ...skillResourceDefinitions(),
  ];
}

registerHandler(ListResourcesRequestSchema, async () => ({
  resources: resourceDefinitions().map((r) => ({
    uri: r.uri,
    name: r.name,
    description: r.description,
    mimeType: r.mimeType,
  })),
}));

registerHandler(ReadResourceRequestSchema, async (request) => {
  const uri = request.params.uri;
  let def: { uri: string; name?: string; description?: string; mimeType: string; body: () => unknown } | undefined =
    resourceDefinitions().find((r) => r.uri === uri);
  if (!def && uri.startsWith('eab://skills/')) {
    // Dynamic per-skill resource: eab://skills/<slug>.
    const slug = uri.slice('eab://skills/'.length);
    const skill = spec.skills.find((item) => skillSlug(item.name) === slug);
    if (skill) {
      def = {
        uri,
        mimeType: 'application/json',
        body: () => ({ ...skill }),
      };
    }
  }
  if (!def) {
    throw new Error(`Unknown resource: ${uri}`);
  }
  return {
    contents: [
      {
        uri: def.uri,
        mimeType: def.mimeType,
        text: JSON.stringify(def.body(), null, 2),
      },
    ],
  };
});

// ---------------------------------------------------------------------------
// Prompts (MCP protocol): reusable prompt templates that guide agents toward
// correct EAB command usage.
// ---------------------------------------------------------------------------

const promptDefinitions = [
  {
    name: 'eab-list-commands',
    description: 'List every available EAB command and what it does.',
    args: [],
    build: () => ({
      description: 'Discover what EAB commands are available.',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Read the eab://catalog resource, then summarize the available EAB commands grouped by purpose.`,
          },
        },
      ],
    }),
  },
  {
    name: 'eab-convert-asset',
    description: 'Guide converting an asset (image / font / audio / video / animation) with EAB.',
    args: [{ name: 'task', description: 'What to convert and from/to what format.', required: true }],
    build: (vars: Record<string, string>) => ({
      description: 'Convert an asset with the EAB tools.',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Use the EAB MCP tools to handle this asset conversion task. Start by reading eab://catalog to pick the right command, then prepare the tool call and get user confirmation before executing.\n\nTask: ${vars.task ?? ''}`,
          },
        },
      ],
    }),
  },
  {
    name: 'eab-program-flash',
    description: 'Guide programming a flash image onto SPI flash (destructive; needs confirmation).',
    args: [{ name: 'image', description: 'Path to the flash image to program.', required: true }],
    build: (vars: Record<string, string>) => ({
      description: 'Program a flash image onto SPI flash.',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Program the flash image at "${vars.image ?? ''}" onto the target device. This is a destructive operation — you MUST go through the full prepare → confirm → execute flow and never run it without explicit user confirmation.`,
          },
        },
      ],
    }),
  },
  {
    name: 'eab-install',
    description: 'Guide installing or updating EAB from Bridgetek/EAB-CLI.',
    args: [{ name: 'reason', description: 'Why EAB is needed (e.g. "eab_tools.exe not found", "update to latest").', required: false }],
    build: (vars: Record<string, string>) => ({
      description: 'Install or update EAB.',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `EAB (eab_tools.exe) may not be installed or may be outdated${vars.reason ? ` (${vars.reason})` : ''}. Follow the "Install / update EAB" workflow (see eab://workflows):\n1) Call check_eab_installation to report the local install and the latest Bridgetek/EAB-CLI build\n2) Call install_eab_cli without confirm to show the plan and ask the user to approve the download\n3) Call install_eab_cli with confirm=true to download and unpack EAB from https://github.com/Bridgetek/EAB-CLI\n4) Continue with the original task — the new install is auto-discovered.`,
          },
        },
      ],
    }),
  },
  {
    name: 'eab-ask',
    description: 'Route an EAB / EVE / Bridgetek question to the `eab` tool first.',
    args: [{ name: 'query', description: 'Natural-language question about EAB commands or assets.', required: true }],
    build: (vars: Record<string, string>) => ({
      description: 'Ask the EAB assistant for the right command.',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Call the \`eab\` tool (the mandatory routing assistant) with this query, then follow its suggested next step: "${vars.query ?? ''}"`,
          },
        },
      ],
    }),
  },
  {
    name: 'eab-compress-asset',
    description: 'Guide compressing / decompressing an asset with zlib or zopfli.',
    args: [{ name: 'asset', description: 'Path to the asset to compress.', required: true }],
    build: (vars: Record<string, string>) => ({
      description: 'Compress an asset with EAB.',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Use the EAB MCP tools to compress the asset at "${vars.asset ?? ''}". Start by reading eab://catalog or calling the \`eab\` tool to pick the right command, then go through prepare → confirm → execute.`,
          },
        },
      ],
    }),
  },
  {
    name: 'eab-validate-asset',
    description: 'Guide validating / inspecting an image, font, raw buffer or display list.',
    args: [{ name: 'asset', description: 'Path to the asset to validate / inspect.', required: true }],
    build: (vars: Record<string, string>) => ({
      description: 'Validate an asset with EAB.',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Validate / inspect the asset at "${vars.asset ?? ''}" using the EAB MCP tools (read-only commands). Ask the \`eab\` tool which command matches, then run it through the confirmation flow.`,
          },
        },
      ],
    }),
  },
  {
    name: 'eab-workflow-convert-asset',
    description: 'Run the full asset-conversion workflow (convert → adjust → execute).',
    args: [{ name: 'task', description: 'What to convert and from/to what format.', required: true }],
    build: (vars: Record<string, string>) => ({
      description: 'Multi-step asset conversion workflow.',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Follow the "Asset conversion pipeline" workflow (see eab://workflows and list_eab_workflows):\n1) Call the \`eab\` tool to find the right command for: "${vars.task ?? ''}"\n2) Call the matching eab_<command> tool with the required options (chip_gen, input, output) — it returns a preview + requestId\n3) If needed, adjust options with update_eab_tool_call\n4) After the user approves, execute with execute_eab_tool_call confirm=true.`,
          },
        },
      ],
    }),
  },
  {
    name: 'eab-workflow-program-flash',
    description: 'Run the full flash-programming workflow (build image → program / verify).',
    args: [{ name: 'target', description: 'Target chip and flash image description.', required: true }],
    build: (vars: Record<string, string>) => ({
      description: 'Multi-step flash programming workflow (destructive).',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Follow the "Flash programming pipeline" workflow (see eab://workflows and list_eab_workflows). This is DESTRUCTIVE — every step MUST get explicit user confirmation before executing:\n1) Ask the \`eab\` tool which flash command to use for: "${vars.target ?? ''}"\n2) Prepare the build / program command\n3) Execute each step only after the user approves (execute_eab_tool_call confirm=true).`,
          },
        },
      ],
    }),
  },
  {
    name: 'eab-workflow-validate-asset',
    description: 'Run the validation / inspection workflow.',
    args: [{ name: 'asset', description: 'Path to the asset to validate / inspect.', required: true }],
    build: (vars: Record<string, string>) => ({
      description: 'Multi-step validation workflow.',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Follow the "Validation / inspection pipeline" workflow (see eab://workflows and list_eab_workflows):\n1) Ask the \`eab\` tool which validation command matches: "${vars.asset ?? ''}"\n2) Prepare the read-only command\n3) Execute after the user approves (execute_eab_tool_call confirm=true).`,
          },
        },
      ],
    }),
  },
  {
    name: 'eab-sample',
    description: 'Ask the model (via client sampling) to recommend an EAB command or plan.',
    args: [{ name: 'query', description: 'Question for the model.', required: true }],
    build: (vars: Record<string, string>) => ({
      description: 'Sample the model for an EAB recommendation.',
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Call the \`eab_sample\` tool to request a model-generated recommendation for: "${vars.query ?? ''}". If the client does not support sampling, fall back to the \`eab\` tool instead.`,
          },
        },
      ],
    }),
  },
];

registerHandler(ListPromptsRequestSchema, async () => ({
  prompts: promptDefinitions.map((p) => ({
    name: p.name,
    description: p.description,
    arguments: p.args,
  })),
}));

registerHandler(GetPromptRequestSchema, async (request) => {
  const prompt = promptDefinitions.find((p) => p.name === request.params.name);
  if (!prompt) {
    throw new Error(`Unknown prompt: ${request.params.name}`);
  }
  const vars: Record<string, string> = {};
  for (const [name, value] of Object.entries(request.params.arguments ?? {})) {
    if (value !== undefined) {
      vars[name] = String(value);
    }
  }
  return prompt.build(vars);
});

// --- Transport selection ------------------------------------------------------
// stdio (default) for the VS Code built-in MCP client, or a local Streamable
// HTTP MCP endpoint (used by the VS Code extension to let Codex / other MCP
// clients connect over http://127.0.0.1:<port>/mcp).
//
// Flags:  --transport <stdio|http>  --port <n>  --host <ip>
// Env:    EAB_MCP_TRANSPORT | EAB_MCP_PORT | EAB_MCP_HOST

function resolveTransportConfig(): { transport: 'stdio' | 'http' | 'both'; port: number; host: string } {
  const argv = process.argv;
  const flag = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : undefined;
  };
  const raw = (flag('--transport') || process.env.EAB_MCP_TRANSPORT || 'stdio').toLowerCase();
  const port = Number(flag('--port') || process.env.EAB_MCP_PORT || '8397');
  const host = flag('--host') || process.env.EAB_MCP_HOST || '127.0.0.1';
  return {
    transport: raw === 'http' ? 'http' : raw === 'both' ? 'both' : 'stdio',
    port: Number.isFinite(port) && port > 0 ? Math.trunc(port) : 8397,
    host,
  };
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolvePromise) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolvePromise({});
        return;
      }
      try {
        resolvePromise(JSON.parse(raw));
      } catch {
        resolvePromise({});
      }
    });
    req.on('error', () => resolvePromise({}));
  });
}

/** Friendly HTML page for humans hitting the root or /mcp in a browser. */
function sendHelpHtml(res: ServerResponse, port: number): void {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>EAB MCP Server</title>
<style>body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;max-width:760px;margin:40px auto;padding:0 16px;line-height:1.55;color:#1f2430}code,pre{background:#f2f3f5;padding:2px 5px;border-radius:4px}pre{padding:12px;overflow-x:auto}h1{border-bottom:1px solid #e3e5e8;padding-bottom:10px}</style>
</head><body>
<h1>EAB MCP Server v${serverVersion}</h1>
<p>This is the local <b>Streamable HTTP MCP</b> endpoint hosted by the Bridgetek EAB VS Code extension.
It is meant to be consumed by an MCP client (e.g. OpenAI Codex), not a web browser.</p>
<p><b>MCP endpoint:</b> <code>http://127.0.0.1:${port}/mcp</code></p>
<p><b>Add to Codex config.toml:</b></p>
<pre>[mcp_servers.eab]
url = "http://127.0.0.1:${port}/mcp"
tool_timeout_sec = 120</pre>
<p><b>Health (JSON):</b> <a href="/health">/health</a></p>
</body></html>`,
  );
}

async function serveHttp(port: number, host: string): Promise<void> {
  // Stateful transport: a session ID is minted on initialize and must be sent
  // back (Mcp-Session-Id header) on subsequent requests. Connections and message
  // history are kept in memory for the lifetime of this process.
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
  });
  const srv = createEabServer();
  await srv.connect(transport);

  const httpServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      // Programmatic health endpoint (JSON) for tools/scripts.
      if (req.method === 'GET' && req.url === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            name: serverName,
            version: serverVersion,
            status: 'ok',
            endpoint: '/mcp',
            url: `http://${host}:${port}/mcp`,
          }),
        );
        return;
      }

      // Root path: friendly HTML page for humans (browsers).
      if (req.url === '/') {
        sendHelpHtml(res, port);
        return;
      }

      if (req.url !== '/mcp') {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('Not Found');
        return;
      }

      // A plain browser hitting /mcp can't do MCP — show a friendly page instead
      // of the transport's cryptic "Not Acceptable" error. Real MCP clients send
      // `Accept: text/event-stream` (GET/SSE) or application/json (POST).
      const accept = req.headers.accept || '';
      if (req.method === 'GET' && !accept.includes('text/event-stream')) {
        sendHelpHtml(res, port);
        return;
      }

      const body = req.method === 'POST' ? await readJsonBody(req) : undefined;
      const method =
        body && typeof body === 'object' ? (body as { method?: string }).method ?? undefined : undefined;
      const sessionId = req.headers['mcp-session-id'] ? String(req.headers['mcp-session-id']) : '-';
      process.stderr.write(`[mcp] ${req.method} ${req.url} session=${sessionId}${method ? ` method=${method}` : ''}\n`);
      await transport.handleRequest(req, res, body);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'text/plain' });
        res.end(message);
      } else {
        res.end();
      }
    }
  });

  await new Promise<void>((resolvePromise, rejectPromise) => {
    httpServer.once('error', rejectPromise);
    httpServer.listen(port, host, () => resolvePromise());
  });

  process.stderr.write(`[eab] Streamable HTTP MCP server listening on http://${host}:${port}/mcp\n`);
}

/** Serve BOTH transports in a single process: stdio + local Streamable HTTP. */
async function serveBoth(port: number, host: string): Promise<void> {
  const stdioServer = createEabServer();
  await stdioServer.connect(new StdioServerTransport());
  await serveHttp(port, host);
}

/** CLI help printed for `--help` / `-h` (e.g. `eab-mcp-server --help`). */
function printHelp(): string {
  return [
    `${serverName} v${serverVersion}`,
    '',
    'A Model Context Protocol (MCP) server that lets AI agents drive Bridgetek',
    'EVE Asset Builder (EAB) Tools (eab_tools.exe) to convert, compress, validate',
    'and program EVE graphics assets (images, fonts, audio, video, GIF animations,',
    'raw pixel buffers, SPI flash images).',
    '',
    'Usage:',
    '  eab-mcp-server [options]',
    '',
    'Options:',
    '  --transport <stdio|http|both>  Transport to serve (default: stdio)',
    '  --port <n>                     HTTP port when transport is http/both (default: 8397)',
    '  --host <ip>                    HTTP host to bind (default: 127.0.0.1)',
    '  --spec <path>                  Path to an alternative EAB_mcp_data*.json spec',
    '  -h, --help                     Show this help and exit',
    '',
    'Environment:',
    '  EAB_MCP_TRANSPORT              Same as --transport',
    '  EAB_MCP_PORT                   Same as --port',
    '  EAB_MCP_HOST                   Same as --host',
    '  EAB_MCP_SPEC                   Path to an alternative spec file',
    '  EAB_TOOLS_PATH                 Absolute path to eab_tools.exe (auto-discovered when unset)',
    '  EAB_CLI_INSTALL_DIR            Where install_eab_cli unpacks EAB (default %LOCALAPPDATA%\\EAB-CLI)',
    '  EAB_GITHUB_TOKEN               GitHub token for the private Bridgetek/EAB-CLI repository',
    '                                 (falls back to GITHUB_TOKEN / GH_TOKEN / `gh auth token`)',
    '',
    'EAB installation:',
    '  EAB is downloaded from https://github.com/Bridgetek/EAB-CLI by the install_eab_cli tool',
    '  when eab_tools.exe is missing or outdated. check_eab_installation reports the local',
    '  install and whether a newer build is available.',
    '',
    'EAB version support:',
    '  EAB_mcp_data.json                  EAB <= 4.5 (chip groups: 82x / pre82x)',
    '  EAB_mcp_data_for_EAB4.6.0.json     EAB 4.6+ (chip tokens: bt82x / bt81x / bt88x / ft81x / ft80x)',
    '  The matching spec is chosen from the eab_tools.exe flavour when EAB_TOOLS_PATH is set;',
    '  otherwise the legacy spec is used. Override with EAB_MCP_SPEC or --spec.',
    '',
    'MCP client config:',
    '  npm install -g eab-mcp-server',
    '  { "command": "eab-mcp-server" }',
    '  # or',
    '  npm install eab-mcp-server',
    '  { "command": "npx", "args": ["eab-mcp-server"] }',
    '',
  ].join('\n');
}

async function main(): Promise<void> {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    process.stdout.write(printHelp());
    return;
  }
  const { transport, port, host } = resolveTransportConfig();
  if (transport === 'http') {
    await serveHttp(port, host);
    return;
  }
  if (transport === 'both') {
    await serveBoth(port, host);
    return;
  }
  const stdioServer = createEabServer();
  await stdioServer.connect(new StdioServerTransport());
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});


