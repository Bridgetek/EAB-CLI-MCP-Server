import { access, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import os from 'node:os';
import { EAB_CLI_REPO_URL, getEabCliInstallDir, readEabToolVersion } from './eabInstaller.js';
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

  // EAB CLI package downloaded by install_eab_cli (Bridgetek/EAB-CLI).
  const autoInstalled = join(getEabCliInstallDir(), 'eab_tools.exe');
  if (await pathExists(autoInstalled)) {
    allHits.add(autoInstalled);
  }

  for (const rootFactory of COMMON_ROOTS) {
    const root = rootFactory(username);
    for (const candidate of await scanForExecutables(root)) {
      allHits.add(candidate);
    }
  }

  return Array.from(allHits).map(normalizePathPath).sort((left, right) => left.localeCompare(right));
}

export interface DiscoveredEabTool {
  path: string;
  version?: string;
  flavor: EabCliFlavor;
  managed: boolean;
}

/** Describe every discovered eab_tools.exe with its version and CLI flavour. */
export async function describeDiscoveredEabTools(): Promise<DiscoveredEabTool[]> {
  const managedDir = getEabCliInstallDir().toLowerCase();
  const paths = await discoverEabToolPaths();
  return paths.map((toolPath) => ({
    path: toolPath,
    version: readEabToolVersion(toolPath),
    flavor: detectEabCliFlavor(toolPath),
    managed: toolPath.toLowerCase().startsWith(managedDir),
  }));
}

export async function resolveEabToolPath(inputPath?: string): Promise<ResolvedToolPathResult> {  const instructions = [
    'Search common EVE Asset Builder installation folders for eab_tools.exe.',
    'If multiple valid executables are found, present them to the user and wait for a selection.',
    `If none are found, call check_eab_installation, then offer to download EAB from ${EAB_CLI_REPO_URL} with install_eab_cli (confirm=true after the user approves).`,
    'If the download is not possible, ask the user to provide the full path to eab_tools.exe.',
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

/** Run a CLI probe and return its combined output (empty string on failure). */
function runCliProbe(toolPath: string, args: string[]): string {
  try {
    const result = spawnSync(toolPath, args, {
      encoding: 'utf8',
      timeout: 20000,
      windowsHide: true,
      shell: false,
    });
    return `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  } catch {
    return '';
  }
}

/**
 * Detect which CLI flavour an eab_tools.exe build speaks.
 *
 * The top-level `--help` of both flavours lists the same `82x` / `pre82x`
 * commands, so the reliable discriminator is whether the legacy chip-group
 * token is actually accepted: EAB <= 4.5 resolves `82x img_cvt`, while EAB 4.6+
 * rejects it with "Tool '82x' not found" and only accepts chip tokens
 * (bt82x / bt81x / bt88x / ft81x / ft80x).
 */
export function detectEabCliFlavor(toolPath: string): EabCliFlavor {
  const legacyProbe = runCliProbe(toolPath, ['82x', 'img_cvt', '--help']);
  if (legacyProbe.trim()) {
    if (/not found/i.test(legacyProbe)) {
      return 'eab46';
    }
    if (/usage:/i.test(legacyProbe)) {
      return 'legacy';
    }
  }

  // Fall back to the chip tokens listed in the top-level help.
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
