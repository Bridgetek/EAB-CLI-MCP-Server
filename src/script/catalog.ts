import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { SpecCatalogCommand } from './spec.js';
import type { CatalogArgument, CatalogEntry, ChipGen, RawCsvRow } from './types.js';

function stripCell(value: string): string {
  return value.trim().replace(/^'+|'+$/g, '').replace(/^"+|"+$/g, '').trim();
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === ',' && !inQuotes) {
      cells.push(stripCell(current));
      current = '';
      continue;
    }

    current += char;
  }

  cells.push(stripCell(current));
  return cells;
}

function toRow(cells: string[]): RawCsvRow | null {
  if (cells.length < 11) {
    return null;
  }

  const [tool_type, target_chip, tool_name, tool_description_short, command, short_flag, long_flag, type, defaultValue, required, description] = cells;
  return {
    tool_type,
    target_chip,
    tool_name,
    tool_description_short,
    command,
    short_flag,
    long_flag,
    type,
    default: defaultValue,
    required,
    description,
  };
}

/**
 * Chip tokens that may prefix a command on the CLI. EAB <= 4.5 uses the group
 * tokens 82x / pre82x; EAB 4.6 uses per-generation tokens. Kept as a list so a
 * new spec can add tokens without touching the parser.
 */
const CHIP_TOKENS = ['82x', 'pre82x', 'bt82x', 'bt81x', 'bt88x', 'ft81x', 'ft80x'];

const CHIP_TOKEN_RE = new RegExp(`^(${CHIP_TOKENS.join('|')})$`, 'i');

export function isChipToken(value: string): boolean {
  return CHIP_TOKEN_RE.test(value.trim());
}

export function extractChipGen(command: string): ChipGen | undefined {
  const match = command.replace(/\s+/g, ' ').trim().match(/eab_tools\.exe\s+(\S+)\s+\S+/i);
  const token = match?.[1]?.toLowerCase();
  return token && isChipToken(token) ? token : undefined;
}

function extractCommandName(command: string): string {
  const normalized = command.replace(/\s+/g, ' ').trim();
  const withChip = normalized.match(/eab_tools\.exe\s+(\S+)\s+(\S+)/i);
  if (withChip?.[1] && isChipToken(withChip[1])) {
    return withChip[2].trim();
  }

  const simple = normalized.match(/eab_tools\.exe\s+(\S+)/i);
  if (simple?.[1]) {
    return simple[1].trim();
  }

  return basename(normalized);
}

export function loadCatalog(csvPath: string): CatalogEntry[] {
  const content = readFileSync(csvPath, 'utf8');
  const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0);
  const rows = lines
    .map((line) => toRow(parseCsvLine(line)))
    .filter((row): row is RawCsvRow => Boolean(row))
    .filter((row) => row.tool_type.toLowerCase() !== 'tool_type');
  const grouped = new Map<string, CatalogEntry>();

  for (const row of rows) {
    const commandName = extractCommandName(row.command);
    const key = `${commandName}::${row.target_chip}::${row.tool_name}`;
    const existing = grouped.get(key);
    const argument: CatalogArgument = {
      shortFlag: row.short_flag,
      longFlag: row.long_flag,
      type: row.type,
      defaultValue: row.default,
      required: row.required.toLowerCase() === 'yes',
      description: row.description,
    };

    if (existing) {
      existing.arguments.push(argument);
      continue;
    }

    grouped.set(key, {
      toolType: row.tool_type,
      targetChip: row.target_chip,
      toolName: row.tool_name,
      descriptionShort: row.tool_description_short,
      command: row.command,
      commandName,
      chipGen: extractChipGen(row.command),
      arguments: [argument],
    });
  }

  return Array.from(grouped.values()).sort((left, right) => left.commandName.localeCompare(right.commandName));
}

/**
 * Build the catalog from inline spec data (EAB_mcp_data.json) instead of a CSV.
 * This is the primary loader — the spec is the single source of truth.
 */
export function loadCatalogFromCommands(commands: SpecCatalogCommand[]): CatalogEntry[] {
  return commands.map((command) => ({
    toolType: command.toolType,
    targetChip: command.targetChip,
    toolName: command.toolName,
    descriptionShort: command.descriptionShort,
    command: command.command,
    commandName: command.commandName,
    chipGen: command.chipGen ?? undefined,
    arguments: command.arguments.map((argument) => ({
      shortFlag: argument.shortFlag,
      longFlag: argument.longFlag,
      type: argument.type,
      defaultValue: argument.defaultValue,
      required: argument.required,
      description: argument.description,
    })),
  }));
}

export function summarizeCatalog(entries: CatalogEntry[]): string {
  const groups = new Map<string, number>();
  for (const entry of entries) {
    groups.set(entry.commandName, (groups.get(entry.commandName) ?? 0) + 1);
  }

  return `${entries.length} catalog entries across ${groups.size} command groups.`;
}

export function findCatalogEntry(
  entries: CatalogEntry[],
  commandName: string,
  targetChip?: string,
  chipTokens?: Record<string, string[]>,
): CatalogEntry | undefined {
  let name = commandName.trim().toLowerCase();
  let chip = targetChip?.trim().toLowerCase();

  // Accept "82x img_cvt" / "bt82x img_cvt" style names and normalize them.
  const chipPrefix = name.match(/^(\S+)\s+(.+)$/);
  if (chipPrefix && isChipToken(chipPrefix[1])) {
    name = chipPrefix[2];
    if (!chip) {
      chip = chipPrefix[1];
    }
  }

  const byName = entries.filter(
    (entry) => entry.commandName.toLowerCase() === name || entry.toolName.toLowerCase() === name,
  );
  if (!chip) {
    return byName[0];
  }

  // Prefer an exact chip-token match (works for both 82x/pre82x and bt82x/bt81x).
  const exact = byName.find((entry) => entry.chipGen?.toLowerCase() === chip);
  if (exact) {
    return exact;
  }

  // Then a token that belongs to a chip family (e.g. ft80x -> bt81x family).
  if (chipTokens) {
    for (const [chipGen, tokens] of Object.entries(chipTokens)) {
      if (tokens.some((token) => token.toLowerCase() === chip)) {
        const family = byName.find((entry) => entry.chipGen?.toLowerCase() === chipGen.toLowerCase());
        if (family) {
          return family;
        }
      }
    }
  }

  return byName.find((entry) => entry.targetChip.toLowerCase() === chip) ?? byName[0];
}

/** True when the CSV row represents a positional argument (short_flag == "(arg)"). */
export function isPositionalArgument(argument: CatalogArgument): boolean {
  return argument.shortFlag === '(arg)' || argument.longFlag === '(arg)';
}

/** Group catalog entries by clean command name, preserving chip variants. */
export function groupCatalogEntries(entries: CatalogEntry[]): Map<string, CatalogEntry[]> {
  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of entries) {
    const list = groups.get(entry.commandName) ?? [];
    list.push(entry);
    groups.set(entry.commandName, list);
  }
  return groups;
}

/**
 * Build the raw CLI argument list for an entry from a plain params object
 * whose keys are the long flag names (e.g. { input_file: 'a.bin' }).
 * Positional arguments ((arg)) are appended without a flag token.
 */
export function buildCliArgs(entry: CatalogEntry, params: Record<string, unknown>): { cliArgs: string[]; missingRequired: string[] } {
  const cliArgs: string[] = [];
  const missingRequired: string[] = [];

  for (const argument of entry.arguments) {
    const longName = argument.longFlag.replace(/^-+/, '');
    if (longName === 'help' || longName === 'version') {
      continue;
    }

    const snakeKey = longName.replace(/-/g, '_');
    const rawKey = longName || argument.shortFlag.replace(/^-+/, '');
    const value = params[snakeKey] ?? params[rawKey];
    const isPositional = isPositionalArgument(argument);

    if (value === undefined || value === null || value === '') {
      if (argument.required && !isPositional) {
        missingRequired.push(argument.longFlag || argument.shortFlag);
      }
      continue;
    }

    if (isPositional) {
      if (Array.isArray(value)) {
        cliArgs.push(...value.map(String));
      } else {
        cliArgs.push(String(value));
      }
      continue;
    }

    const isFlag = argument.type.toLowerCase() === 'flag';
    if (isFlag) {
      if (Boolean(value)) {
        cliArgs.push(argument.longFlag ? `--${longName}` : argument.shortFlag);
      }
      continue;
    }

    const flagToken = argument.longFlag ? `--${longName}` : argument.shortFlag;
    if (Array.isArray(value)) {
      // Multi-value options (e.g. --map-nand <bad> <good>, path (multiple)).
      cliArgs.push(flagToken, ...value.map(String));
      continue;
    }
    cliArgs.push(flagToken, String(value));
  }

  return { cliArgs, missingRequired };
}

/** Build a full argv (including chip token + command name) for spawning. */
export function buildCommandArgv(entry: CatalogEntry, cliArgs: string[], chipToken?: string): string[] {
  const chip = chipToken ?? entry.chipGen;
  return [...(chip ? [chip] : []), entry.commandName, ...cliArgs];
}

/** Render an example invocation with placeholders for required flags. */
export function buildExampleInvocation(entry: CatalogEntry, chipToken?: string): string {
  const parts: string[] = ['eab_tools.exe'];
  const chip = chipToken ?? entry.chipGen;
  if (chip) {
    parts.push(chip);
  }
  parts.push(entry.commandName);

  // Required positional arguments first.
  for (const argument of entry.arguments) {
    if (argument.required && isPositionalArgument(argument)) {
      parts.push(`<${argument.longFlag || 'arg'}>`);
    }
  }

  // Then required flags.
  for (const argument of entry.arguments) {
    if (!argument.required || isPositionalArgument(argument)) {
      continue;
    }
    const longName = argument.longFlag.replace(/^-+/, '');
    if (longName === 'help' || longName === 'version') {
      continue;
    }
    const flag = argument.longFlag ? `--${longName}` : argument.shortFlag;
    parts.push(flag, `<${longName || 'value'}>`);
  }
  return parts.join(' ');
}

export function formatCommandPreview(toolPath: string, commandName: string, cliArgs: string[]): string {
  const normalizedPath = toolPath.trim();
  const quotedPath = normalizedPath.includes(' ') ? `"${normalizedPath}"` : normalizedPath;
  const renderedArgs = cliArgs.map((arg) => (arg.includes(' ') ? `"${arg}"` : arg)).join(' ');
  return `${quotedPath} ${commandName}${renderedArgs ? ` ${renderedArgs}` : ''}`.trim();
}

export function describeEntry(entry: CatalogEntry): string {
  const requiredCount = entry.arguments.filter((argument) => argument.required).length;
  return `${entry.commandName} (${entry.targetChip}) — ${entry.toolName}${entry.descriptionShort ? `: ${entry.descriptionShort}` : ''} [${requiredCount} required option(s)]`;
}

export function getRequiredFlags(entry: CatalogEntry): string[] {
  return entry.arguments
    .filter((argument) => argument.required && !isPositionalArgument(argument))
    .flatMap((argument) => [argument.shortFlag, argument.longFlag].filter((flag) => flag.length > 0));
}
