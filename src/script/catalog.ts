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

export function extractChipGen(command: string): ChipGen | undefined {
  const match = command.replace(/\s+/g, ' ').trim().match(/eab_tools\.exe\s+(82x|pre82x)\s+\S+/i);
  return match?.[1]?.toLowerCase() as ChipGen | undefined;
}

function extractCommandName(command: string): string {
  const normalized = command.replace(/\s+/g, ' ').trim();
  const withChip = normalized.match(/eab_tools\.exe\s+(?:82x|pre82x)\s+(\S+)/i);
  if (withChip?.[1]) {
    return withChip[1].trim();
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

export function findCatalogEntry(entries: CatalogEntry[], commandName: string, targetChip?: string): CatalogEntry | undefined {
  let name = commandName.trim().toLowerCase();
  let chip = targetChip?.trim().toLowerCase();

  // Accept "82x img_cvt" / "pre82x font" style names and normalize them.
  const chipPrefix = name.match(/^(82x|pre82x)\s+(.+)$/);
  if (chipPrefix) {
    name = chipPrefix[2];
    if (!chip) {
      chip = chipPrefix[1] === '82x' ? 'bt82x' : 'pre-bt82x';
    }
  }

  return entries.find((entry) => {
    const commandMatches = entry.commandName.toLowerCase() === name || entry.toolName.toLowerCase() === name;
    const chipMatches = !chip || entry.targetChip.toLowerCase() === chip;
    return commandMatches && chipMatches;
  });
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
    cliArgs.push(flagToken, String(value));
  }

  return { cliArgs, missingRequired };
}

/** Build a full argv (including chip generation + command name) for spawning. */
export function buildCommandArgv(entry: CatalogEntry, cliArgs: string[]): string[] {
  return [...(entry.chipGen ? [entry.chipGen] : []), entry.commandName, ...cliArgs];
}

/** Render an example invocation with placeholders for required flags. */
export function buildExampleInvocation(entry: CatalogEntry): string {
  const parts: string[] = ['eab_tools.exe'];
  if (entry.chipGen) {
    parts.push(entry.chipGen);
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
