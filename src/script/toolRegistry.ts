import type { CatalogArgument, CatalogEntry, ToolDefinition } from './types.js';
import { isPositionalArgument } from './catalog.js';

/**
 * Infer a JSON-Schema property type from the CSV "type" column.
 *   flag            -> boolean
 *   int / IntRange  -> integer
 *   float           -> number
 *   choice[a|b|c]   -> string + enum
 *   path / string / anything else -> string
 */
function inferJsonType(type: string): { jsonType: string; enum?: string[] } {
  const lower = type.trim().toLowerCase();
  if (lower === 'flag') {
    return { jsonType: 'boolean' };
  }
  if (lower === 'int' || /^intrange\(/.test(lower)) {
    return { jsonType: 'integer' };
  }
  if (lower === 'float') {
    return { jsonType: 'number' };
  }
  const choice = type.match(/choice\[([^\]]+)\]/i);
  if (choice) {
    return {
      jsonType: 'string',
      enum: choice[1]
        .split('|')
        .map((item) => item.trim())
        .filter(Boolean),
    };
  }
  return { jsonType: 'string' };
}

function describeArgument(argument: CatalogArgument): string {
  const parts: string[] = [];
  if (argument.description) {
    parts.push(argument.description);
  }
  const flagParts: string[] = [];
  if (argument.shortFlag && argument.shortFlag !== '(arg)') {
    flagParts.push(argument.shortFlag);
  }
  if (argument.longFlag) {
    flagParts.push(`--${argument.longFlag.replace(/^-+/, '')}`);
  }
  if (flagParts.length > 0) {
    parts.push(`Flag: ${flagParts.join(' / ')}`);
  }
  if (isPositionalArgument(argument)) {
    parts.push('Positional argument (no flag)');
  }
  if (argument.defaultValue) {
    parts.push(`Default: ${argument.defaultValue}`);
  }
  parts.push(argument.required ? '(required)' : '(optional)');
  return parts.join(' | ');
}

function entrySummary(entry: CatalogEntry): string {
  return `${entry.toolName} (${entry.targetChip})${entry.descriptionShort ? `: ${entry.descriptionShort}` : ''}`;
}

/**
 * Build one typed MCP tool per EAB command group (e.g. eab_img_cvt, eab_font,
 * eab_audio, eab_video, eab_flash_gen, ...). Chip-specific commands expose a
 * chip_gen selector; the "Both" commands (compress, bin2c, font_info) do not.
 *
 * Each generated tool keeps the server's safety model: it always creates a
 * confirmation request first, then executes immediately only when confirm=true.
 */
export function buildEabToolDefinitions(catalog: CatalogEntry[]): ToolDefinition[] {
  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of catalog) {
    const list = groups.get(entry.commandName) ?? [];
    list.push(entry);
    groups.set(entry.commandName, list);
  }

  const definitions: ToolDefinition[] = [];

  for (const [commandName, entries] of groups) {
    const has82x = entries.some((entry) => entry.targetChip === 'BT82X');
    const hasPre82x = entries.some((entry) => entry.targetChip === 'Pre-BT82X');
    const representative = entries.find((entry) => entry.targetChip === 'BT82X') ?? entries[0];

    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    const seen = new Set<string>();

    for (const argument of representative.arguments) {
      const longName = argument.longFlag.replace(/^-+/, '');
      if (longName === 'help' || longName === 'version') {
        continue;
      }
      // Schema keys are snake_case (output_dir); both output_dir and output-dir are accepted by buildCliArgs.
      const key = (longName || argument.shortFlag.replace(/^-+/, '')).replace(/-/g, '_');
      if (!key || seen.has(key)) {
        continue;
      }
      seen.add(key);

      const { jsonType, enum: enumValues } = inferJsonType(argument.type);
      const property: Record<string, unknown> = {
        type: jsonType,
        description: describeArgument(argument),
      };
      if (enumValues && enumValues.length > 0) {
        property.enum = enumValues;
      }
      properties[key] = property;

      if (argument.required && !isPositionalArgument(argument)) {
        required.push(key);
      }
    }

    // Only commands that carry a chip-generation prefix in the CSV (e.g. "82x img_cvt")
    // expose a chip_gen selector. Legacy "Both" commands (compress, bin2c, font_info) do not.
    if (representative.chipGen !== undefined) {
      if (has82x && hasPre82x) {
        properties.chip_gen = {
          type: 'string',
          enum: ['82x', 'pre82x'],
          description: 'Target chip generation. Use "82x" for BT82X or "pre82x" for BT81X/BT88X/FT8XX.',
        };
      } else if (has82x) {
        properties.chip_gen = {
          type: 'string',
          enum: ['82x'],
          description: 'Target chip generation (BT82X only).',
        };
      } else {
        properties.chip_gen = {
          type: 'string',
          enum: ['pre82x'],
          description: 'Target chip generation (Pre-BT82X only).',
        };
      }
    }

    properties.EAB_TOOL_PATH = {
      type: 'string',
      description: 'Optional absolute path to eab_tools.exe. When omitted the server auto-discovers it.',
    };

    const chipNote = has82x && hasPre82x ? 'Available for both BT82X and Pre-BT82X.' : has82x ? 'BT82X only.' : 'Pre-BT82X only.';
    definitions.push({
      name: `eab_${commandName}`,
      description:
        `${entrySummary(representative)}. ${chipNote} Provide the typed options; the server builds the exact eab_tools.exe invocation. ` +
        'Execution always requires confirmation: this tool returns a preview + requestId, then run execute_eab_tool_call with confirm=true after the user approves. Use update_eab_tool_call to adjust the options first if needed.',
      inputSchema: {
        type: 'object',
        properties,
        required,
        additionalProperties: false,
      },
    });
  }

  return definitions.sort((left, right) => left.name.localeCompare(right.name));
}

/**
 * Pick the catalog entry for a command group, honoring an optional chip_gen.
 * Defaults to the BT82X variant when present.
 */
export function selectEntryForCommand(
  groups: Map<string, CatalogEntry[]>,
  commandName: string,
  chipGen?: string,
): CatalogEntry | undefined {
  const group = groups.get(commandName.trim().toLowerCase());
  if (!group) {
    return undefined;
  }

  const normalized = chipGen?.trim().toLowerCase();
  if (normalized === 'pre82x' || normalized === 'pre-bt82x') {
    return group.find((entry) => entry.targetChip === 'Pre-BT82X') ?? group[0];
  }
  if (normalized === '82x' || normalized === 'bt82x') {
    return group.find((entry) => entry.targetChip === 'BT82X') ?? group[0];
  }
  return group.find((entry) => entry.targetChip === 'BT82X') ?? group[0];
}
