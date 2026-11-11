import { access, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import os from 'node:os';
import type { ResolvedToolPathResult } from './types.js';

/**
 * CLI flavour of an eab_tools.exe build.
 *   - 'eab46'  : EAB 4.6+ — chip-generation tokens (bt82x / bt81x / bt88x / ft81x / ft80x)
 *   - 'legacy' : EAB <= 4.5 — chip-group tokens (82x / pre82x)
 *   - 'unknown': could not be determined (missing exe, timeout, unexpected output)
 */
export type EabCliFlavor = 'eab46' | 'legacy' | 'unknown';

const EAB46_CHIP_TOKENS = ['bt82x', 'bt81x', 'bt88x', 'ft81x', 'ft80x'];
const LEGACY_CHIP_TOKENS = ['82x', 'pre82x'];

const COMMON_ROOTS = [
  (username: string) => `C:\\Users\\Public\\Documents`,
  (username: string) => `C:\\Users\\${username}\\Documents`,
  () => `C:\\Program Files`,
  () => `C:\\Program Files (x86)`,
];

function normalizePathPath(value: string): string {
  return value.replaceAll('/', '\\').replace(/\\+/g, '\\').trim();
}

async function pathExists(candidate: string): Promise<boolean> {
  try {
    await access(candidate, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function scanForExecutables(rootPath: string): Promise<string[]> {
  const hits: string[] = [];
  try {
    const entries = await readdir(rootPath, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      if (!entry.name.toLowerCase().startsWith('eve asset builder')) {
        continue;
      }
      const toolPath = join(rootPath, entry.name, 'tools', 'eab_tools.exe');
      if (await pathExists(toolPath)) {
        hits.push(toolPath);
      }
    }
  } catch {
    // Ignore missing roots or access-denied directories.
  }
  return hits;
}

export async function discoverEabToolPaths(): Promise<string[]> {
  const username = os.userInfo().username || process.env.USERNAME || 'User';
  const allHits = new Set<string>();

  for (const rootFactory of COMMON_ROOTS) {
    const root = rootFactory(username);
    for (const candidate of await scanForExecutables(root)) {
      allHits.add(candidate);
    }
  }

  return Array.from(allHits).map(normalizePathPath).sort((left, right) => left.localeCompare(right));
}

export async function resolveEabToolPath(inputPath?: string): Promise<ResolvedToolPathResult> {
  const instructions = [
    'Search common EVE Asset Builder installation folders for eab_tools.exe.',
    'If multiple valid executables are found, present them to the user and wait for a selection.',
    'If none are found, ask the user to provide the full path to eab_tools.exe.',
  ];

  // Explicit argument wins; then the EAB_TOOLS_PATH environment variable.
  const requested = inputPath?.trim() || process.env.EAB_TOOLS_PATH?.trim();

  if (requested && requested.length > 0) {
    const normalized = normalizePathPath(requested);
    if (normalized.toLowerCase().endsWith('eab_tools.exe') && (await pathExists(normalized))) {
      return {
        status: 'valid',
        selectedPath: normalized,
        discoveredPaths: [normalized],
        instructions,
      };
    }
  }

  const discoveredPaths = await discoverEabToolPaths();
  if (discoveredPaths.length > 1) {
    return {
      status: 'choose_eab_tool_path',
      discoveredPaths,
      instructions,
    };
  }

  if (discoveredPaths.length === 1) {
    return {
      status: 'valid',
      selectedPath: discoveredPaths[0],
      discoveredPaths,
      instructions,
    };
  }

  return {
    status: 'ask_user_for_eab_tool_path',
    discoveredPaths,
    instructions,
  };
}

/** Run `eab_tools.exe --help` and return its stdout (empty string on failure). */
function readCliHelp(toolPath: string): string {
  try {
    const result = spawnSync(toolPath, ['--help'], {
      encoding: 'utf8',
      timeout: 15000,
      windowsHide: true,
      shell: false,
    });
    return `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  } catch {
    return '';
  }
}

/**
 * Detect which CLI flavour an eab_tools.exe build speaks, by inspecting the chip
 * tokens listed in its `--help` output. EAB 4.6 lists bt82x / bt81x / bt88x /
 * ft81x / ft80x; EAB <= 4.5 lists 82x / pre82x.
 */
export function detectEabCliFlavor(toolPath: string): EabCliFlavor {
  const help = readCliHelp(toolPath).toLowerCase();
  if (!help.trim()) {
    return 'unknown';
  }
  if (EAB46_CHIP_TOKENS.some((token) => new RegExp(`\\b${token}\\b`).test(help))) {
    return 'eab46';
  }
  if (LEGACY_CHIP_TOKENS.some((token) => new RegExp(`\\b${token}\\b`).test(help))) {
    return 'legacy';
  }
  return 'unknown';
}
