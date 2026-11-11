import type { CatalogArgument, CatalogEntry, ToolDefinition, TypedToolsConfig } from './types.js';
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

/** Chip tokens accepted for a catalog chipGen (command family). */
function tokensForChipGen(chipGen: string, config: TypedToolsConfig): string[] {
  return config.chipTokens?.[chipGen] ?? [chipGen];
}

/** Human-readable chip note for a command group, derived from its chip families. */
function chipNoteFor(chipGens: string[], config: TypedToolsConfig): string {
  if (chipGens.length === 0) {
    return 'Available for all chips.';
  }
  const tokens = chipGens.flatMap((chipGen) => tokensForChipGen(chipGen, config));
  return `Chip tokens: ${tokens.join(', ')}.`;
}

/**
 * Build one typed MCP tool per EAB command group (e.g. eab_img_cvt, eab_font,
 * eab_audio, eab_video, eab_flash_gen, ...). Chip-specific commands expose a
 * chip selector; commands shared by every chip (compress, bin2c, font_info) do not.
 *
 * Names, selector param names and the description note come from the spec's
 * typedTools configuration, so the same engine can generate tools for any
 * catalog by supplying a different config.
 */
export function buildEabToolDefinitions(catalog: CatalogEntry[], config: TypedToolsConfig): ToolDefinition[] {
  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of catalog) {
    const list = groups.get(entry.commandName) ?? [];
    list.push(entry);
    groups.set(entry.commandName, list);
  }

  const definitions: ToolDefinition[] = [];

  for (const [commandName, entries] of groups) {
    const chipGens = Array.from(
      new Set(entries.map((entry) => entry.chipGen).filter((chipGen): chipGen is string => Boolean(chipGen))),
    );
    const representative = entries.find((entry) => entry.chipGen !== undefined) ?? entries[0];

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
      if (argument.type.trim().toLowerCase() === 'int int' || /multiple/i.test(argument.type)) {
        // Multi-value option: accept an array of values.
        property.type = 'array';
        property.items = { type: jsonType === 'integer' ? 'integer' : 'string' };
        delete property.enum;
      }
      properties[key] = property;

      if (argument.required && !isPositionalArgument(argument)) {
        required.push(key);
      }
    }

    // Only commands that carry a chip token in the CSV (e.g. "82x img_cvt" or
    // "bt82x img_cvt") expose a chip selector. Shared commands do not.
    if (chipGens.length > 0) {
      const tokens = chipGens.flatMap((chipGen) => tokensForChipGen(chipGen, config));
      properties[config.chipParam] = {
        type: 'string',
        enum: tokens,
        description: `Target chip token. One of: ${tokens.join(', ')}.`,
      };
    }

    properties[config.pathParam] = {
      type: 'string',
      description: 'Optional absolute path to the CLI executable. When omitted the server auto-discovers it.',
    };

    definitions.push({
      name: `${config.prefix}${commandName}`,
      handler: config.handler,
      description:
        `${entrySummary(representative)}. ${chipNoteFor(chipGens, config)} Provide the typed options; the server builds the exact CLI invocation. ` +
        config.descriptionNote,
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
 * Pick the catalog entry for a command group, honoring an optional chip token.
 * Defaults to the first chip-specific variant when present.
 */
export function selectEntryForCommand(
  groups: Map<string, CatalogEntry[]>,
  commandName: string,
  chipToken?: string,
  config?: TypedToolsConfig,
): CatalogEntry | undefined {
  const group = groups.get(commandName.trim().toLowerCase());
  if (!group) {
    return undefined;
  }

  const normalized = chipToken?.trim().toLowerCase();
  if (normalized) {
    // Exact chip-token match first (82x / pre82x / bt82x / bt81x / ...).
    const exact = group.find((entry) => entry.chipGen?.toLowerCase() === normalized);
    if (exact) {
      return exact;
    }
    // Then a token that belongs to a chip family (e.g. ft80x -> bt81x family).
    if (config?.chipTokens) {
      for (const [chipGen, tokens] of Object.entries(config.chipTokens)) {
        if (tokens.some((token) => token.toLowerCase() === normalized)) {
          const family = group.find((entry) => entry.chipGen?.toLowerCase() === chipGen.toLowerCase());
          if (family) {
            return family;
          }
        }
      }
    }
    // Finally a target-chip name match (BT82X / Pre-BT82X).
    const byTarget = group.find((entry) => entry.targetChip.toLowerCase() === normalized);
    if (byTarget) {
      return byTarget;
    }
  }

  return group.find((entry) => entry.chipGen !== undefined) ?? group[0];
}
