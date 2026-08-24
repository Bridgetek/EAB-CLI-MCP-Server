import { readFileSync } from 'node:fs';
import type { ToolDefinition, TypedToolsConfig } from './types.js';

export interface SkillSpec {
  name: string;
  description?: string;
}

export interface SpecCatalogArgument {
  shortFlag: string;
  longFlag: string;
  type: string;
  defaultValue: string;
  required: boolean;
  description: string;
}

export interface SpecCatalogCommand {
  toolType: string;
  targetChip: string;
  toolName: string;
  descriptionShort: string;
  command: string;
  commandName: string;
  chipGen?: '82x' | 'pre82x' | null;
  arguments: SpecCatalogArgument[];
}

/** The single MCP server specification, loaded from EAB_mcp_data.json. */
export interface McpSpec {
  server: {
    name: string;
    version: string;
    description?: string;
    /** Server Instructions — returned to the client on initialize to steer the model. */
    instructions?: string;
  };
  skills: SkillSpec[];
  messages: Record<string, string>;
  outputs: {
    statuses: string[];
    [key: string]: unknown;
  };
  /** Catalog commands are embedded inline — the spec is the single source of truth. */
  catalog: { commands: SpecCatalogCommand[] };
  typedTools: TypedToolsConfig;
  tools: ToolDefinition[];
}

/** Load and minimally validate a spec file. */
export function loadSpec(specPath: string): McpSpec {
  const raw = readFileSync(specPath, 'utf8');
  const parsed = JSON.parse(raw) as McpSpec;

  if (!parsed || typeof parsed !== 'object') {
    throw new Error(`Invalid MCP spec: ${specPath} — expected an object.`);
  }
  if (!parsed.server?.name || !Array.isArray(parsed.tools)) {
    throw new Error(`Invalid MCP spec: ${specPath} — missing server.name or tools array.`);
  }
  parsed.messages ??= {};
  parsed.outputs ??= { statuses: [] };
  parsed.skills ??= [];
  parsed.catalog ??= { commands: [] };
  parsed.typedTools ??= {
    enabled: false,
    prefix: '',
    handler: 'typed',
    chipParam: 'chip_gen',
    pathParam: 'EAB_TOOL_PATH',
    mandatoryConfirmation: true,
    descriptionNote: '',
  };

  return parsed;
}

/** Format a message template from the spec: "No pending request found for {requestId}." */
export function msg(spec: McpSpec, key: string, vars?: Record<string, unknown>): string {
  const template = spec.messages[key];
  if (template === undefined) {
    return key;
  }
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    vars && name in vars ? String(vars[name]) : match,
  );
}
