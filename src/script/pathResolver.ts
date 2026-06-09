import { access, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';
import type { ResolvedToolPathResult } from './types.js';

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

  if (inputPath && inputPath.trim().length > 0) {
    const normalized = normalizePathPath(inputPath);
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
