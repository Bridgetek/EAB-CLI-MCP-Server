"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const promises_1 = require("node:fs/promises");
const node_fs_1 = require("node:fs");
const node_child_process_1 = require("node:child_process");
const node_util_1 = require("node:util");
const node_path_1 = require("node:path");
const node_os_1 = __importDefault(require("node:os"));
/**
 * EAB MCP Server — VS Code extension host.
 *
 * This extension wraps the Bridgetek Eve Asset Builder MCP server so it can be
 * distributed and installed through the Visual Studio Code Marketplace.
 *
 * Registration:
 *  - Programmatic — the bundled server is registered through
 *    `contributes.mcpServerDefinitionProviders` in package.json plus
 *    `vscode.lm.registerMcpServerDefinitionProvider` in this file (the modern,
 *    supported mechanism). VS Code lists the server in "MCP: List Servers" and
 *    starts it (node server/dist/index.js) on demand. No user mcp.json needed.
 *    NOTE: the old declarative `contributes.mcp` extension point was removed
 *    from VS Code and must not be used.
 *  - The extension exposes commands to configure the `eab_tools.exe` path; the
 *    server is refreshed by VS Code automatically when the path changes.
 *
 * The bundled MCP server runs locally over stdio and launches `eab_tools.exe`.
 * It exposes MCP tools (incl. the mandatory `eab` routing tool), Server
 * Instructions (returned on initialize so the model routes any eab / EVE /
 * Bridgetek request through `eab` first), resources (eab://catalog,
 * eab://skills, eab://skills/<slug>, eab://instructions, eab://tools,
 * eab://prompts, eab://workflows, eab://server), prompts (eab-list-commands,
 * eab-ask, eab-convert-asset, eab-compress-asset, eab-validate-asset,
 * eab-workflow-*, eab-sample, eab-program-flash), workflows (via
 * list_eab_workflows / eab-workflow-* prompts), sampling (eab_sample) and
 * skill definitions (list_eab_skills / eab://skills/<slug>).
 * Assets (images / fonts / audio / video / animations / flash) are converted
 * only after the mandatory two-step confirmation flow is approved.
 */
const SERVER_NAME = 'EAB MCP Server';
/** Common installation roots where EVE Asset Builder may be installed. */
const COMMON_ROOTS = [
    (username) => `C:\\Users\\Public\\Documents`,
    (username) => `C:\\Users\\${username}\\Documents`,
    () => `C:\\Program Files`,
    () => `C:\\Program Files (x86)`,
];
/** Managed install folder used by the server's install_eab_cli tool. */
function managedInstallDir() {
    const override = process.env.EAB_CLI_INSTALL_DIR?.trim();
    if (override) {
        return override;
    }
    const localAppData = process.env.LOCALAPPDATA?.trim() || (0, node_path_1.join)(node_os_1.default.homedir(), 'AppData', 'Local');
    return (0, node_path_1.join)(localAppData, 'EAB-CLI');
}
async function pathExists(candidate) {
    try {
        await (0, promises_1.access)(candidate, node_fs_1.constants.F_OK);
        return true;
    }
    catch {
        return false;
    }
}
/** Scan a root directory for `<root>/EVE Asset Builder <ver>/tools/eab_tools.exe`. */
async function scanForExecutables(rootPath) {
    const hits = [];
    try {
        const entries = await (0, promises_1.readdir)(rootPath, { withFileTypes: true });
        for (const entry of entries) {
            if (!entry.isDirectory()) {
                continue;
            }
            if (!entry.name.toLowerCase().startsWith('eve asset builder')) {
                continue;
            }
            const toolPath = (0, node_path_1.join)(rootPath, entry.name, 'tools', 'eab_tools.exe');
            if (await pathExists(toolPath)) {
                hits.push(toolPath);
            }
        }
    }
    catch {
        // Ignore missing roots or access-denied directories.
    }
    return hits;
}
/** Discover all installed `eab_tools.exe` executables, newest-looking first. */
async function discoverEabToolPaths() {
    const username = node_os_1.default.userInfo().username || process.env.USERNAME || 'User';
    const allHits = new Set();
    // EAB downloaded by the server's install_eab_cli tool (Bridgetek/EAB-CLI).
    const managed = (0, node_path_1.join)(managedInstallDir(), 'eab_tools.exe');
    if (await pathExists(managed)) {
        allHits.add(managed);
    }
    for (const rootFactory of COMMON_ROOTS) {
        const root = rootFactory(username);
        for (const candidate of await scanForExecutables(root)) {
            allHits.add(candidate);
        }
    }
    // Sort so higher versions come first: "EVE Asset Builder 2.0.0" before "1.5.0".
    const normalized = Array.from(allHits).map((p) => p.replaceAll('/', '\\'));
    normalized.sort((left, right) => {
        const verMatch = (s) => s.match(/\d+(?:\.\d+)+/)?.[0] ?? '';
        const rv = verMatch(right).split('.').map(Number);
        const lv = verMatch(left).split('.').map(Number);
        for (let i = 0; i < Math.max(rv.length, lv.length); i++) {
            const r = rv[i] ?? 0;
            const l = lv[i] ?? 0;
            if (r !== l) {
                return r - l;
            }
        }
        return left.localeCompare(right);
    });
    return normalized;
}
/** Build the environment object passed to the spawned MCP server process. */
function buildEnv(context) {
    const config = vscode.workspace.getConfiguration('eabMCP');
    const configuredPath = config.get('eabToolPath', '').trim();
    const env = {};
    if (configuredPath) {
        env.EAB_TOOLS_PATH = configuredPath;
    }
    // Only pin EAB_MCP_SPEC when the user explicitly chose a spec. Otherwise the
    // server auto-selects the spec matching the installed eab_tools.exe flavour
    // (EAB <= 4.5 -> EAB_mcp_data.json, EAB 4.6+ -> EAB_mcp_data_for_EAB4.6.0.json).
    const customSpec = config.get('specPath', '').trim();
    if (customSpec) {
        env.EAB_MCP_SPEC = customSpec;
    }
    return { env, configuredPath };
}
/** Persist the chosen path into the setting and the live env object. */
async function saveEabToolPath(env, path) {
    if (path) {
        await vscode.workspace.getConfiguration('eabMCP').update('eabToolPath', path, vscode.ConfigurationTarget.Global);
        env.EAB_TOOLS_PATH = path;
    }
    else {
        await vscode.workspace.getConfiguration('eabMCP').update('eabToolPath', '', vscode.ConfigurationTarget.Global);
        delete env.EAB_TOOLS_PATH;
    }
}
/** Verify the bundled server entry exists on disk so it can be started. */
async function ensureServerBundle(entryPoint) {
    const exists = await pathExists(entryPoint.fsPath);
    if (!exists) {
        void vscode.window.showErrorMessage(`EAB MCP bundled server not found at: ${entryPoint.fsPath}. Reinstall the extension.`);
    }
    return exists;
}
/**
 * Present a dropdown so the user can pick which eab_tools.exe to use — the
 * auto-discovered installs are listed at the top (like CMake listing toolchains),
 * followed by "browse / type / clear" actions.
 *
 * Returns:
 *   - a non-empty string when the user picked a concrete path,
 *   - `''` when the user chose to clear the path,
 *   - `undefined` when the user cancelled.
 */
async function chooseEabToolPath(env, configuredPath) {
    const discovered = await discoverEabToolPaths();
    const items = discovered.map((p) => ({
        label: `$(file-binary) ${p}`,
        description: 'Discovered installation',
        detail: p,
    }));
    let currentMarker = '';
    if (configuredPath) {
        currentMarker = `(current: ${configuredPath}) `;
    }
    items.push({
        label: '$(file) Browse for eab_tools.exe...',
        description: 'Open a file picker',
        alwaysShow: true,
    }, {
        label: '$(pencil) Type the path manually...',
        description: `${currentMarker}Paste or enter the full path`,
        alwaysShow: true,
    }, {
        label: '$(x) Clear EAB_TOOLS_PATH',
        description: 'Use runtime auto-discovery',
        alwaysShow: true,
    });
    const picked = await vscode.window.showQuickPick(items, {
        placeHolder: discovered.length > 0
            ? `Select eab_tools.exe${configuredPath ? ` (current: ${configuredPath})` : ''}`
            : 'No eab_tools.exe found. Choose another way to set the path.',
        ignoreFocusOut: true,
    });
    if (!picked) {
        return undefined;
    }
    // Auto-discovered entry (starts with "$(file-binary) ").
    if (picked.label.startsWith('$(file-binary) ')) {
        return picked.label.slice('$(file-binary) '.length);
    }
    if (picked.label.startsWith('$(file)')) {
        const fileUri = await vscode.window.showOpenDialog({
            canSelectFiles: true,
            canSelectFolders: false,
            canSelectMany: false,
            openLabel: 'Select eab_tools.exe',
            title: 'Select eab_tools.exe',
            filters: { Executables: ['exe'], 'All files': ['*'] },
        });
        if (!fileUri || fileUri.length === 0) {
            return undefined;
        }
        return fileUri[0].fsPath;
    }
    if (picked.label.startsWith('$(pencil)')) {
        const options = {
            prompt: 'Enter the absolute path to eab_tools.exe',
            placeHolder: 'C:\\Users\\Public\\Documents\\EVE Asset Builder\\1.5.0\\tools\\eab_tools.exe',
            value: configuredPath || undefined,
            ignoreFocusOut: true,
            validateInput: (value) => (value.trim() ? undefined : 'Path must not be empty.'),
        };
        const typed = await vscode.window.showInputBox(options);
        if (typed === undefined) {
            return undefined;
        }
        return typed.trim();
    }
    // Clear the configured path.
    return '';
}
// --- Local Streamable HTTP MCP bridge (for Codex / other MCP clients) ---------
// On activation the extension spawns the bundled server in `--transport http`
// mode on 127.0.0.1:<eabMCP.httpPort>. Codex connects to it with:
//   [mcp_servers.eab]
//   url = "http://127.0.0.1:<port>/mcp"
// No authentication is required on the loopback interface (matches the Codex
// docs: when no credential source resolves, Codex connects without auth).
const httpOutput = vscode.window.createOutputChannel('EAB MCP HTTP Server');
let httpBridge;
/** Find a Node.js runtime able to run the bundled server on this machine. */
function findNodeExecutable() {
    const override = process.env.EAB_MCP_NODE?.trim();
    if (override) {
        return override;
    }
    const candidates = [];
    for (const dir of (process.env.PATH || '').split(';')) {
        if (dir) {
            candidates.push((0, node_path_1.join)(dir, 'node.exe'));
        }
    }
    candidates.push((0, node_path_1.join)(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe'));
    for (const candidate of candidates) {
        if ((0, node_fs_1.existsSync)(candidate)) {
            return candidate;
        }
    }
    return process.execPath; // last resort: the editor's own runtime
}
/** Stop the currently running HTTP bridge (if any). */
function stopHttpBridge() {
    if (httpBridge) {
        httpBridge.kill();
        httpBridge = undefined;
    }
}
/** True when the EAB MCP server is already answering on the given port (health or root). */
async function isEabServerRunning(port) {
    for (const path of ['/health', '/']) {
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 1500);
            const res = await fetch(`http://127.0.0.1:${port}${path}`, { signal: ctrl.signal });
            clearTimeout(timer);
            if (res.ok) {
                const body = (await res.json().catch(() => undefined));
                if (body?.name === 'EAB MCP server') {
                    return true;
                }
            }
        }
        catch {
            // Not reachable / not our server — keep probing the next path.
        }
    }
    return false;
}
/** PID of the process that is LISTENING on the given port, if any. */
async function getPidListeningOn(port) {
    try {
        const { stdout } = await (0, node_util_1.promisify)(node_child_process_1.exec)('netstat -ano', { windowsHide: true, timeout: 5000 });
        const pattern = new RegExp(`TCP\\s+\\S+:${port}\\s+\\S+\\s+LISTENING\\s+(\\d+)`, 'i');
        for (const line of stdout.split(/\r?\n/)) {
            const m = line.match(pattern);
            if (m) {
                return Number(m[1]);
            }
        }
    }
    catch {
        // ignore
    }
    return undefined;
}
/** Start (or restart) the local Streamable HTTP MCP server used by Codex. */
async function startHttpBridge(context) {
    stopHttpBridge();
    const config = vscode.workspace.getConfiguration('eabMCP');
    if (!config.get('httpEnabled', true)) {
        return;
    }
    const port = config.get('httpPort', 8397);
    // A stale EAB bridge from a previous VS Code session may still hold the port.
    // Stop it so we start a fresh one with the current bundle/env (avoids EADDRINUSE).
    if (await isEabServerRunning(port)) {
        const stalePid = await getPidListeningOn(port);
        if (stalePid) {
            httpOutput.appendLine(`[eab] Stopping stale EAB HTTP server (pid ${stalePid}) on http://127.0.0.1:${port}/mcp.`);
            try {
                process.kill(stalePid);
                await new Promise((resolvePromise) => setTimeout(resolvePromise, 400));
            }
            catch (err) {
                httpOutput.appendLine(`[eab] Could not stop stale server: ${err instanceof Error ? err.message : String(err)}`);
            }
        }
    }
    const entryPoint = vscode.Uri.joinPath(context.extensionUri, 'server', 'dist', 'index.js');
    if (!(0, node_fs_1.existsSync)(entryPoint.fsPath)) {
        httpOutput.appendLine(`[eab] Bundled server not found at ${entryPoint.fsPath} — HTTP bridge disabled.`);
        return;
    }
    const env = buildEnv(context).env;
    const node = findNodeExecutable();
    httpOutput.appendLine(`[eab] Starting local HTTP MCP server -> http://127.0.0.1:${port}/mcp (node: ${node})`);
    const child = (0, node_child_process_1.spawn)(node, [entryPoint.fsPath, '--transport', 'http', '--port', String(port)], {
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
    });
    child.stderr?.on('data', (d) => httpOutput.append(d.toString()));
    child.on('exit', (code) => {
        if (code !== 0) {
            httpOutput.appendLine(`[eab] HTTP MCP server exited with code ${code ?? '?'}.`);
            httpOutput.appendLine('[eab] If the port is still in use by an orphaned EAB server, fully quit VS Code,');
            httpOutput.appendLine('[eab] or change eabMCP.httpPort / run "EAB MCP server: Restart local HTTP server".');
        }
    });
    httpBridge = child;
}
// --- Automatic Codex registration: BOTH `codex mcp add` AND a direct config.toml
// write run on activation (parallel, best effort). Every step is logged to the
// "EAB MCP Codex" output channel so each path can be verified while testing.
const codexOutput = vscode.window.createOutputChannel('EAB MCP Codex');
/** Resolve the Codex config.toml path ($CODEX_HOME overrides the default). */
function resolveCodexConfigPath() {
    const home = process.env.CODEX_HOME?.trim();
    const base = home || (0, node_path_1.join)(node_os_1.default.homedir(), '.codex');
    return (0, node_path_1.join)(base, 'config.toml');
}
/** Locate the Codex CLI executable on this machine. */
function findCodexCli() {
    const override = process.env.EAB_MCP_CODEX?.trim();
    if (override && (0, node_fs_1.existsSync)(override)) {
        return override;
    }
    // Newest codex.exe under the OpenAI Codex bin folder (hash changes per install).
    const binRoot = (0, node_path_1.join)(process.env.LOCALAPPDATA || '', 'OpenAI', 'Codex', 'bin');
    if ((0, node_fs_1.existsSync)(binRoot)) {
        let best;
        let bestMtime = 0;
        for (const entry of (0, node_fs_1.readdirSync)(binRoot, { withFileTypes: true })) {
            if (!entry.isDirectory()) {
                continue;
            }
            const candidate = (0, node_path_1.join)(binRoot, entry.name, 'codex.exe');
            if ((0, node_fs_1.existsSync)(candidate)) {
                const mtime = (0, node_fs_1.statSync)(candidate).mtimeMs;
                if (mtime > bestMtime) {
                    bestMtime = mtime;
                    best = candidate;
                }
            }
        }
        if (best) {
            return best;
        }
    }
    // PATH scan.
    for (const dir of (process.env.PATH || '').split(';')) {
        if (dir) {
            const candidate = (0, node_path_1.join)(dir, 'codex.exe');
            if ((0, node_fs_1.existsSync)(candidate)) {
                return candidate;
            }
        }
    }
    return undefined;
}
/** Whether automatic Codex registration is enabled by settings. */
function codexRegistrationEnabled() {
    const config = vscode.workspace.getConfiguration('eabMCP');
    return config.get('httpEnabled', true) && config.get('autoRegisterCodex', true);
}
/** URL of the local streamable HTTP MCP server (per settings). */
function eabHttpUrl() {
    const config = vscode.workspace.getConfiguration('eabMCP');
    return `http://127.0.0.1:${config.get('httpPort', 8397)}/mcp`;
}
/**
 * Upsert one `[mcp_servers.<name>...]` block in a config.toml string, preserving
 * the rest of the file. Descendant tables like `[mcp_servers.<name>.env]` belong
 * to the block; sibling sections like `[mcp_servers.eab-stdio]` do not. Returns
 * the original text when the block already matches.
 */
function upsertCodexSection(text, sectionName, block) {
    const header = `[mcp_servers.${sectionName}]`;
    const lines = text.split('\n');
    const start = lines.findIndex((l) => l.trim() === header);
    if (start === -1) {
        const trimmed = text.replace(/\s+$/, '');
        return trimmed ? `${trimmed}\n\n${block}\n` : `${block}\n`;
    }
    let end = start + 1;
    while (end < lines.length) {
        const t = lines[end].trim();
        if (t.startsWith('[') && t !== header && !t.startsWith(`[mcp_servers.${sectionName}.`)) {
            break;
        }
        end++;
    }
    const head = lines.slice(0, start);
    const tail = lines.slice(end).join('\n').replace(/^\s*\n+/, '');
    return [...head, `${block}\n`, tail].join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '\n');
}
/** Path 2/2 — append (or update) BOTH Codex entries (HTTP + stdio) using node:fs. */
function registerWithCodexConfig(context) {
    const configPath = resolveCodexConfigPath();
    const url = eabHttpUrl();
    const node = findNodeExecutable();
    const launcher = vscode.Uri.joinPath(context.extensionUri, 'scripts', 'eab-mcp-launcher.mjs').fsPath;
    const httpBlock = ['[mcp_servers.eab]', `url = "${url}"`, 'tool_timeout_sec = 120'].join('\n');
    // Single-quoted literal strings keep Windows backslashes verbatim (valid TOML).
    const stdioBlock = [
        '[mcp_servers.eab-stdio]',
        `command = '${node}'`,
        `args = ['${launcher}']`,
        'startup_timeout_sec = 60',
    ].join('\n');
    try {
        let text = '';
        try {
            text = (0, node_fs_1.readFileSync)(configPath, 'utf8');
        }
        catch {
            // config.toml doesn't exist yet — it will be created.
        }
        let updated = upsertCodexSection(text, 'eab', httpBlock);
        updated = upsertCodexSection(updated, 'eab-stdio', stdioBlock);
        const summary = updated === text ? 'already up to date' : 'updated';
        if (updated !== text) {
            (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(configPath), { recursive: true });
            (0, node_fs_1.writeFileSync)(configPath, updated, 'utf8');
        }
        codexOutput.appendLine(`[eab] registered eab mcp server with config.toml (http=${url}, stdio=${launcher}) ${summary}: ${configPath}`);
    }
    catch (err) {
        codexOutput.appendLine(`[eab] failed to update Codex config.toml: ${err instanceof Error ? err.message : String(err)}`);
    }
}
/** Run one `codex mcp add <args...>` command and log the result. */
async function runCodexAdd(codex, args) {
    codexOutput.appendLine(`[eab] running: codex mcp add ${args.slice(2).join(' ')}  (codex: ${codex})`);
    await new Promise((resolvePromise) => {
        const child = (0, node_child_process_1.spawn)(codex, args, {
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
        });
        let out = '';
        child.stdout?.on('data', (d) => {
            out += d.toString();
            codexOutput.append(d.toString());
        });
        child.stderr?.on('data', (d) => codexOutput.append(d.toString()));
        child.on('error', (err) => {
            codexOutput.appendLine(`[eab] codex mcp add failed: ${err.message}`);
            resolvePromise();
        });
        child.on('exit', (code) => {
            if (code === 0) {
                const detail = out.trim() ? `: ${out.trim()}` : '';
                codexOutput.appendLine(`[eab] codex mcp add successful${detail}`);
            }
            else {
                codexOutput.appendLine(`[eab] codex mcp add exited with code ${code ?? '?'}`);
            }
            resolvePromise();
        });
    });
}
/** Path 1/2 — register BOTH transports via the Codex CLI (HTTP + stdio). */
async function registerWithCodexCli(context) {
    const codex = findCodexCli();
    if (!codex) {
        codexOutput.appendLine('[eab] codex mcp add skipped: Codex CLI not found.');
        return;
    }
    const url = eabHttpUrl();
    const node = findNodeExecutable();
    const launcher = vscode.Uri.joinPath(context.extensionUri, 'scripts', 'eab-mcp-launcher.mjs').fsPath;
    await runCodexAdd(codex, ['mcp', 'add', 'eab', '--url', url]);
    await runCodexAdd(codex, ['mcp', 'add', 'eab-stdio', '--', node, launcher]);
}
/** Run BOTH registration paths (fs config.toml write + `codex mcp add`), in parallel. */
async function registerWithCodex(context) {
    if (!codexRegistrationEnabled()) {
        codexOutput.appendLine('[eab] codex registration disabled (eabMCP.httpEnabled / eabMCP.autoRegisterCodex).');
        return;
    }
    registerWithCodexConfig(context);
    await registerWithCodexCli(context);
}
/** True when some process holds an established TCP connection to the bridge port. */
async function isAnyClientConnected(port) {
    const { stdout } = await (0, node_util_1.promisify)(node_child_process_1.exec)('netstat -an', { windowsHide: true, timeout: 5000 });
    const needle = new RegExp(`:${port}\\s`, 'i');
    return stdout
        .split(/\r?\n/)
        .some((line) => /ESTABLISHED/i.test(line) && needle.test(line));
}
/** Log a hint when Codex is installed but has not connected to the HTTP bridge yet. */
async function hintIfCodexNotConnected(port) {
    try {
        if (await isAnyClientConnected(port)) {
            codexOutput.appendLine(`[eab] Codex is connected to http://127.0.0.1:${port}/mcp.`);
            return;
        }
        if (!findCodexCli()) {
            return; // Codex not installed — nothing to hint.
        }
        codexOutput.appendLine(`[eab] No Codex connection to http://127.0.0.1:${port}/mcp detected yet.`);
        codexOutput.appendLine('[eab] Hint: restart the Codex thread / reload the window so it reloads config.toml');
        codexOutput.appendLine('[eab]       and connects to the EAB MCP server, then ask it to "list the available eab tools".');
    }
    catch (err) {
        codexOutput.appendLine(`[eab] connection check failed: ${err instanceof Error ? err.message : String(err)}`);
    }
}
async function activate(context) {
    const serverDir = vscode.Uri.joinPath(context.extensionUri, 'server');
    const entryPoint = vscode.Uri.joinPath(serverDir, 'dist/index.js');
    // Commands are registered FIRST so they always exist, even if later
    // auto-discovery steps throw.
    let env = {};
    // --- MCP server registration ---
    // VS Code no longer supports the old declarative `contributes.mcp` extension
    // point (it was removed from the product). The supported way for an extension
    // to expose an MCP server is `contributes.mcpServerDefinitionProviders` plus
    // `vscode.lm.registerMcpServerDefinitionProvider`. Without this, the server is
    // never registered, never shown in "MCP: List Servers" and never auto-started.
    const mcpServerLabel = 'EAB MCP Server';
    const mcpVersion = context.extension.packageJSON?.version ?? '0.0.6';
    const mcpChanged = new vscode.EventEmitter();
    const mcpProvider = vscode.lm.registerMcpServerDefinitionProvider('eab-mcp-server', {
        // Let VS Code know to re-discover / refresh the server when the tool path changes.
        onDidChangeMcpServerDefinitions: mcpChanged.event,
        provideMcpServerDefinitions: () => [
            new vscode.McpStdioServerDefinition(mcpServerLabel, process.execPath, // use the editor's own Node.js runtime
            [entryPoint.fsPath], buildEnv(context).env, mcpVersion),
        ],
        resolveMcpServerDefinition: (server) => {
            // Re-apply the latest EAB_TOOLS_PATH / spec env right before the server starts.
            const def = server;
            def.env = { ...def.env, ...buildEnv(context).env };
            return def;
        },
    });
    context.subscriptions.push(mcpProvider, mcpChanged);
    // Command-palette command: pick / input the path to eab_tools.exe and set
    // the EAB_TOOLS_PATH environment variable (persisted via the eabMCP.eabToolPath setting).
    const inputToolPathCmd = vscode.commands.registerCommand('eabMCP.inputToolPath', async () => {
        try {
            const { env: freshEnv, configuredPath: freshPath } = buildEnv(context);
            env = freshEnv;
            const chosenPath = await chooseEabToolPath(env, freshPath);
            if (chosenPath === undefined) {
                return;
            }
            await saveEabToolPath(env, chosenPath);
            mcpChanged.fire();
            void startHttpBridge(context); // apply the new EAB_TOOLS_PATH to the HTTP bridge
            if (chosenPath) {
                void vscode.window.showInformationMessage(`EAB_TOOLS_PATH set to: ${chosenPath}.`);
            }
            else {
                void vscode.window.showInformationMessage('EAB_TOOLS_PATH cleared. The server will auto-discover eab_tools.exe at runtime.');
            }
        }
        catch (err) {
            void vscode.window.showErrorMessage(`EAB MCP: failed to set tool path: ${String(err)}`);
        }
    });
    context.subscriptions.push(inputToolPathCmd);
    // Provide a command to verify the MCP server configuration.
    const registerCmd = vscode.commands.registerCommand('eabMCP.registerServer', async () => {
        const chosen = await vscode.window.showInformationMessage('The EAB MCP server is registered via mcpServerDefinitionProviders and started by VS Code on demand. Reload the window to restart it after a configuration change.', 'Reload Window');
        if (chosen) {
            await vscode.commands.executeCommand('workbench.action.reloadWindow');
        }
    });
    context.subscriptions.push(registerCmd);
    // Restart the local HTTP MCP server (Codex endpoint) on demand.
    const restartHttpCmd = vscode.commands.registerCommand('eabMCP.restartHttpServer', async () => {
        await startHttpBridge(context);
        void vscode.window.showInformationMessage('EAB local HTTP MCP server restarted.');
    });
    context.subscriptions.push(restartHttpCmd);
    // Re-register the EAB server with Codex on demand.
    const registerCodexCmd = vscode.commands.registerCommand('eabMCP.registerWithCodex', async () => {
        void registerWithCodex(context);
        void vscode.window.showInformationMessage('EAB MCP server registered with Codex.');
    });
    context.subscriptions.push(registerCodexCmd);
    // Keep the HTTP bridge and Codex registration in sync with the relevant settings.
    context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('eabMCP.httpEnabled') ||
            event.affectsConfiguration('eabMCP.httpPort') ||
            event.affectsConfiguration('eabMCP.autoRegisterCodex')) {
            void startHttpBridge(context);
            void registerWithCodex(context);
        }
    }));
    // Diagnostic command: inspect resolved bundle paths.
    const infoCmd = vscode.commands.registerCommand('eabMCP.showInfo', async () => {
        const msg = [
            `EAB MCP Server extension`,
            `Entry point : ${entryPoint.fsPath}`,
            `Spec file   : ${env.EAB_MCP_SPEC ?? '(auto-selected from the eab_tools.exe flavour)'}`,
            `EAB_TOOLS_PATH: ${env.EAB_TOOLS_PATH ?? '(auto-discovered at runtime)'}`,
            `HTTP bridge : http://127.0.0.1:${vscode.workspace.getConfiguration('eabMCP').get('httpPort', 8397)}/mcp (for Codex)`,
            `Registration: mcpServerDefinitionProviders + lm.registerMcpServerDefinitionProvider`,
        ].join('\n');
        await vscode.window.showInformationMessage(msg, { modal: true });
    });
    context.subscriptions.push(infoCmd);
    // --- Post-registration setup (non-fatal if it fails) ---
    try {
        const built = buildEnv(context);
        env = built.env;
        const configuredPath = built.configuredPath;
        // Ensure the bundled server exists so VS Code can start it on demand
        // (via the declarative contributes.mcp entry).
        await ensureServerBundle(entryPoint);
        // Start the local Streamable HTTP MCP server for Codex (if enabled).
        await startHttpBridge(context);
        context.subscriptions.push({ dispose: () => stopHttpBridge() });
        // Auto-register with Codex: fs config.toml write + `codex mcp add` (HTTP + stdio).
        void registerWithCodex(context);
        // Delayed check: warn if no Codex process has connected to the HTTP bridge.
        const eabCfg = vscode.workspace.getConfiguration('eabMCP');
        if (eabCfg.get('httpEnabled', true)) {
            const httpPort = eabCfg.get('httpPort', 8397);
            const hintTimer = setTimeout(() => {
                void hintIfCodexNotConnected(httpPort);
            }, 10_000);
            context.subscriptions.push({ dispose: () => clearTimeout(hintTimer) });
        }
        // OPTIONAL, NON-BLOCKING: let the user pick / input eab_tools.exe. The EAB
        // server already started above, so ignoring or cancelling this never disables
        // it — when no path is set, eab_tools.exe is auto-discovered at runtime.
        void chooseEabToolPath(env, configuredPath).then(async (chosen) => {
            if (chosen === undefined) {
                return;
            }
            await saveEabToolPath(env, chosen);
            mcpChanged.fire(); // refresh the VS Code stdio MCP server env
            void startHttpBridge(context); // apply the new EAB_TOOLS_PATH to the HTTP bridge
        });
    }
    catch (err) {
        console.error(`[EAB MCP] Post-registration setup failed (commands still available): ${String(err)}`);
    }
}
function deactivate() {
    // No explicit cleanup required; the stdio server process is managed by VS Code.
}
//# sourceMappingURL=extension.js.map