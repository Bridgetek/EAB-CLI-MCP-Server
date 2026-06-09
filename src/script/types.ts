export type MessageDirection = 'inbound' | 'outbound' | 'system';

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

export interface CatalogEntry {
  toolType: string;
  targetChip: string;
  toolName: string;
  descriptionShort: string;
  command: string;
  commandName: string;
  arguments: CatalogArgument[];
}

export interface MessageRecord {
  id: string;
  timestamp: string;
  direction: MessageDirection;
  source: string;
  payload: unknown;
}

export interface PendingRequest {
  requestId: string;
  timestamp: string;
  commandName: string;
  toolPath?: string;
  cliArgs: string[];
  summary: string;
  confirmationRequired: boolean;
  catalogEntry?: CatalogEntry;
}

export interface MessageStore {
  serverName: string;
  messages: MessageRecord[];
  pendingRequests: PendingRequest[];
}

export interface ResolvedToolPathResult {
  status: 'valid' | 'choose_eab_tool_path' | 'ask_user_for_eab_tool_path' | 'needs_eab_tool_path';
  selectedPath?: string;
  discoveredPaths: string[];
  instructions: string[];
}
