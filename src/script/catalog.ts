import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { CatalogArgument, CatalogEntry, RawCsvRow } from './types.js';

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

function extractCommandName(command: string): string {
  const normalized = command.replace(/\s+/g, ' ').trim();
  const match = normalized.match(/eab_tools\.exe\s+(.+)$/i);
  if (match?.[1]) {
    return match[1].trim();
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
      arguments: [argument],
    });
  }

  return Array.from(grouped.values()).sort((left, right) => left.commandName.localeCompare(right.commandName));
}

export function summarizeCatalog(entries: CatalogEntry[]): string {
  const groups = new Map<string, number>();
  for (const entry of entries) {
    groups.set(entry.commandName, (groups.get(entry.commandName) ?? 0) + 1);
  }

  return `${entries.length} catalog entries across ${groups.size} command groups.`;
}

export function findCatalogEntry(entries: CatalogEntry[], commandName: string, targetChip?: string): CatalogEntry | undefined {
  const normalizedCommand = commandName.trim().toLowerCase();
  const normalizedChip = targetChip?.trim().toLowerCase();

  return entries.find((entry) => {
    const commandMatches = entry.commandName.toLowerCase() === normalizedCommand || entry.toolName.toLowerCase() === normalizedCommand;
    const chipMatches = !normalizedChip || entry.targetChip.toLowerCase() === normalizedChip;
    return commandMatches && chipMatches;
  });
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
    .filter((argument) => argument.required)
    .flatMap((argument) => [argument.shortFlag, argument.longFlag].filter((flag) => flag.length > 0));
}
