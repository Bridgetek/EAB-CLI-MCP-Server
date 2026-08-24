#!/usr/bin/env node
/**
 * setup-codex.mjs — register the EAB MCP server with OpenAI Codex on THIS machine.
 *
 * Portable onboarding for any machine — run once after cloning the repo:
 *
 *   node scripts/setup-codex.mjs [--port 8397]   # default: point Codex at the VS Code-hosted HTTP server
 *   node scripts/setup-codex.mjs --stdio [--tool-path "C:\...\eab_tools.exe"]   # stdio launcher fallback
 *   node scripts/setup-codex.mjs --remove         # remove the EAB entry
 *   node scripts/setup-codex.mjs --config <path>  # target a different config (test)
 *   node scripts/setup-codex.mjs --print          # just print what would be written
 *
 * DEFAULT (recommended): the VS Code extension hosts a local Streamable HTTP
 * MCP server on 127.0.0.1:<port>/mcp (see eabMCP.httpEnabled / httpPort).
 * Codex just connects to that URL:
 *
 *   [mcp_servers.eab]
 *   url = "http://127.0.0.1:<port>/mcp"
 *
 * No node path, launcher or tool-path is needed — the extension spawns the
 * server when VS Code launches and passes EAB_TOOLS_PATH itself. Requires VS
 * Code to be running with this extension.
 *
 * --stdio alternative: writes a node + launcher entry so Codex spawns the
 * server itself (works without VS Code running). Uses eab-mcp-launcher.mjs,
 * which resolves the bundle/spec dynamically.
 */
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const LAUNCHER_PATH = join(HERE, 'eab-mcp-launcher.mjs');

function parseArgs(argv) {
  const out = { toolPath: '', config: '', remove: false, print: false, stdio: false, port: 8397 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--tool-path') out.toolPath = argv[++i] ?? '';
    else if (a === '--config') out.config = argv[++i] ?? '';
    else if (a === '--port') out.port = Number(argv[++i]) || 8397;
    else if (a === '--stdio') out.stdio = true;
    else if (a === '--remove') out.remove = true;
    else if (a === '--print') out.print = true;
  }
  return out;
}

function defaultConfigPath() {
  const home = process.env.CODEX_HOME || join(homedir(), '.codex');
  return join(home, 'config.toml');
}

/** Locate a usable Node.js on this machine (stable preference order). */
function findNode() {
  const override = process.env.EAB_MCP_NODE?.trim();
  if (override && existsSync(override)) return override;

  try {
    const onPath = execFileSync('where', ['node'], { encoding: 'utf8' })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (onPath.length) return onPath[0];
  } catch {
    /* node not on PATH */
  }

  // Fallback PATH scan (works on non-Windows too).
  const pathVar = process.env.PATH || '';
  const exeNames = process.platform === 'win32' ? ['node.exe', 'node'] : ['node'];
  for (const dir of pathVar.split(';').concat(pathVar.split(':')).filter(Boolean)) {
    for (const exe of exeNames) {
      const cand = join(dir, exe);
      if (existsSync(cand)) return cand;
    }
  }

  const programFilesNode = join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe');
  if (existsSync(programFilesNode)) return programFilesNode;

  // Newest node.exe shipped with the OpenAI Codex runtime (path hash varies per install).
  const runtimeRoot = join(process.env.LOCALAPPDATA || '', 'OpenAI', 'Codex', 'runtimes');
  if (existsSync(runtimeRoot)) {
    let best = '';
    let bestMtime = 0;
    const walk = (dir) => {
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (e.name === 'node.exe') {
          const m = statSync(full).mtimeMs;
          if (m > bestMtime) {
            bestMtime = m;
            best = full;
          }
        }
      }
    };
    walk(runtimeRoot);
    if (best) return best;
  }
  return '';
}

/** Build the TOML block for the stdio launcher mode. Literal strings keep backslashes. */
function buildStdioBlock(nodePath, toolPath) {
  const lines = [
    '[mcp_servers.eab]',
    `command = '${nodePath.replace(/'/g, "''")}'`,
    `args = ['${LAUNCHER_PATH.replace(/'/g, "''")}']`,
    'startup_timeout_sec = 60',
  ];
  if (toolPath && toolPath.trim()) {
    lines.push('', '[mcp_servers.eab.env]', `EAB_TOOLS_PATH = '${toolPath.trim().replace(/'/g, "''")}'`);
  }
  return lines.join('\n');
}

/** Build the TOML block for the streamable HTTP mode (Codex connects to the VS Code-hosted server). */
function buildHttpBlock(port) {
  return [
    '[mcp_servers.eab]',
    `url = 'http://127.0.0.1:${port}/mcp'`,
    'tool_timeout_sec = 120',
  ].join('\n');
}

/**
 * Replace or remove the existing [mcp_servers.eab...] block(s), preserving the
 * rest of the file. Any line that starts with `[mcp_servers.eab` (including
 * descendant tables like [mcp_servers.eab.env]) belongs to the block.
 */
function editConfig(text, block, remove) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trim() === '[mcp_servers.eab]');
  if (start === -1) {
    if (remove) return text;
    const trimmed = text.replace(/\s+$/, '');
    return trimmed ? `${trimmed}\n\n${block}\n` : `${block}\n`;
  }

  let end = start + 1;
  while (end < lines.length) {
    const t = lines[end].trim();
    if (t.startsWith('[') && !t.startsWith('[mcp_servers.eab')) break;
    end++;
  }

  const head = lines.slice(0, start);
  const tail = lines.slice(end).join('\n').replace(/^\s*\n+/, ''); // trim blank line after the block
  const core = remove ? '' : `${block}\n`;
  const rebuilt = [...head, core, tail].join('\n');
  return rebuilt.replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '\n');
}

function main() {
  const { toolPath, config, remove, print, stdio, port } = parseArgs(process.argv.slice(2));
  const configPath = config || defaultConfigPath();

  if (!existsSync(configPath)) {
    console.error(`[setup-codex] Codex config not found: ${configPath}`);
    console.error('  Expected OpenAI Codex to be installed (creates ~/.codex/config.toml).');
    process.exit(1);
  }

  if (stdio && !existsSync(LAUNCHER_PATH)) {
    console.error(`[setup-codex] Missing launcher: ${LAUNCHER_PATH}`);
    process.exit(1);
  }

  let block;
  if (stdio) {
    const nodePath = findNode();
    if (!nodePath) {
      console.error('[setup-codex] No Node.js found on this machine.');
      console.error('  Install Node.js 18+ from https://nodejs.org, or set EAB_MCP_NODE.');
      process.exit(1);
    }
    block = buildStdioBlock(nodePath, toolPath);
  } else {
    block = buildHttpBlock(port);
  }

  const original = readFileSync(configPath, 'utf8');
  const updated = editConfig(original, block, remove);

  if (print) {
    console.log(`config  : ${configPath}`);
    console.log(`mode    : ${stdio ? 'stdio (launcher)' : 'streamable http'}`);
    console.log(remove ? '[remove] would remove [mcp_servers.eab]' : block);
    return;
  }

  if (updated === original) {
    console.log(remove ? '[setup-codex] No [mcp_servers.eab] entry to remove — nothing to do.'
                        : '[setup-codex] No change needed.');
  } else {
    writeFileSync(configPath, updated, 'utf8');
    console.log(remove ? '[setup-codex] Removed [mcp_servers.eab] from ' + configPath
                        : `[setup-codex] Wrote [mcp_servers.eab] to ${configPath}`);
    console.log('  mode    = ' + (stdio ? 'stdio (launcher)' : 'streamable http'));
    if (stdio) console.log('  node     = ' + findNode());
  }

  console.log('\nVerify with:  codex mcp list');
  if (!stdio) {
    console.log('Note: the streamable HTTP mode requires VS Code to be running with this extension');
    console.log('      (it hosts the server on launch). For a setup that works without VS Code,');
    console.log('      re-run with --stdio.');
  }
  console.log('Then restart Codex (or start a new session) and ask it to list the EAB tools.');
}

main();
