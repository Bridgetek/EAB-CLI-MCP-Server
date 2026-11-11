#!/usr/bin/env node
/**
 * eab-mcp-launcher.mjs — portable launcher for the Bridgetek EAB MCP server.
 *
 * Resolves everything at runtime so the SAME setup works on any machine:
 *
 *   - server bundle : EAB_MCP_SERVER env  →  newest installed VS Code extension
 *                     →  repo sibling (<repo>/public/vscode/server/dist/index.js)
 *   - node runtime  : uses the node that is running this script (process.execPath),
 *                     so the bootstrap (.cmd / PATH) is the only node dependency
 *   - spec file     : EAB_MCP_SPEC env  →  <bundle dir>/EAB_mcp_data.json
 *   - eab_tools.exe : EAB_TOOLS_PATH env (optional — the server auto-discovers it
 *                     under C:\Users\Public\Documents\EVE Asset Builder\...)
 *
 * It then spawns the real server with stdio inherited, so MCP JSON-RPC flows
 * straight through to the calling client (Codex, Claude, Cursor, ...).
 *
 * Diagnostics:  node eab-mcp-launcher.mjs --print-paths
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Newest installed EAB VS Code extension bundle (picks the highest version). */
function findInstalledBundle() {
  const extRoot = join(homedir(), '.vscode', 'extensions');
  let entries;
  try {
    entries = readdirSync(extRoot);
  } catch {
    return undefined;
  }
  const candidates = entries
    .filter((name) => /^bridgetek\.bridgetek-eab-mcp-server-extension-/.test(name))
    .map((name) => join(extRoot, name, 'server', 'dist', 'index.js'))
    .filter(existsSync)
    .sort();
  return candidates.length ? candidates[candidates.length - 1] : undefined;
}

/** Order: env override → installed extension → repo sibling. */
function resolveBundle() {
  const fromEnv = process.env.EAB_MCP_SERVER?.trim();
  if (fromEnv && existsSync(fromEnv)) {
    return fromEnv;
  }
  return (
    findInstalledBundle() ||
    join(HERE, '..', 'server', 'dist', 'index.js') // repo sibling
  );
}

function main() {
  const bundle = resolveBundle();
  if (!bundle) {
    console.error('[eab-mcp-launcher] Cannot locate the EAB MCP server bundle.');
    console.error(
      '  Fix: set EAB_MCP_SERVER=<abs path to server/dist/index.js>, install the VS Code',
      '  extension, or run this from a clone of the EAB-CLI-MCP-Server repo.',
    );
    process.exit(1);
  }

  // Only pin EAB_MCP_SPEC when the user set it explicitly. Otherwise the server
  // auto-selects the spec matching the installed eab_tools.exe flavour.
  const spec = process.env.EAB_MCP_SPEC?.trim() || '(auto-selected from the eab_tools.exe flavour)';

  if (process.argv.includes('--print-paths')) {
    console.log(`bundle = ${bundle}`);
    console.log(`spec   = ${spec}`);
    console.log(`node   = ${process.execPath}`);
    console.log(`eab    = ${process.env.EAB_TOOLS_PATH || '(auto-discovered by server)'}`);
    return;
  }

  const env = { ...process.env };
  if (process.env.EAB_MCP_SPEC?.trim()) {
    env.EAB_MCP_SPEC = process.env.EAB_MCP_SPEC.trim();
  }
  const child = spawn(process.execPath, [bundle], {
    env,
    stdio: 'inherit',
    windowsHide: false,
  });

  child.on('error', (err) => {
    console.error('[eab-mcp-launcher] failed to spawn the EAB MCP server:', err.message);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
    }
    process.exit(code ?? 0);
  });
  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => child.kill(sig));
  }
}

main();
