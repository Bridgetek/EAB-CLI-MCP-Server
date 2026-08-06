export interface RawCsvRow {
  tool_type: string;
  target_chip: string;
  tool_name: string;
  tool_description_short: string;
  command: string;
  short_flag: string;
  long_flag: string;
  type: string;
  default: string;
  required: string;
  description: string;
}

export interface CatalogArgument {
  shortFlag: string;
  longFlag: string;
  type: string;
  defaultValue: string;
  required: boolean;
  description: string;
}

export type ChipGen = '82x' | 'pre82x';

export interface CatalogEntry {
  toolType: string;
  targetChip: string;
  toolName: string;
  descriptionShort: string;
  command: string;
  commandName: string;
  /** Chip generation prefix found in the command, e.g. "82x" for "eab_tools.exe 82x img_cvt". */
  chipGen?: ChipGen;
  arguments: CatalogArgument[];
}

/** A single MCP tool definition (name + description + JSON schema). */
export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Internal handler id used by the engine to dispatch calls. Not part of tools/list. */
  handler?: string;
}

/** Configuration that drives generation of one typed tool per catalog command group. */
export interface TypedToolsConfig {
  enabled: boolean;
  prefix: string;
  handler: string;
  chipParam: string;
  pathParam: string;
  mandatoryConfirmation: boolean;
  descriptionNote: string;
}

export interface CatalogSearchHit {
  entry: CatalogEntry;
  score: number;
  matchedOn: string[];
}

export interface IntentAnalysis {
  isImage: boolean;
  isFont: boolean;
  isAudio: boolean;
  isVideo: boolean;
  isAnimation: boolean;
  isFlash: boolean;
  isCompress: boolean;
  isConvert: boolean;
  isDisassemble: boolean;
  isHelp: boolean;
}

export interface PendingRequest {
  requestId: string;
  timestamp: string;
  commandName: string;
  toolPath?: string;
  cliArgs: string[];
  /** Structured options (snake_case keys) used to build cliArgs. Present for typed eab_* requests. */
  options?: Record<string, unknown>;
  /** Chip generation prefix (82x / pre82x) when the command is chip-specific. */
  chipGen?: string;
  summary: string;
  confirmationRequired: boolean;
  catalogEntry?: CatalogEntry;
}

export interface ResolvedToolPathResult {
  status: 'valid' | 'choose_eab_tool_path' | 'ask_user_for_eab_tool_path' | 'needs_eab_tool_path';
  selectedPath?: string;
  discoveredPaths: string[];
  instructions: string[];
}
