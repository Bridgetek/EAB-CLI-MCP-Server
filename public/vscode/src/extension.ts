import * as vscode from 'vscode';
import { access, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';

/**
 * EAB MCP Server — VS Code extension host.
 *
 * This extension wraps the Bridgetek Eve Asset Builder MCP server so it can be
 * distributed and installed through the Visual Studio Code Marketplace.
 *
 * Two registration paths are offered:
 *   1. Declarative  — via `contributes.mcp` in package.json (works out of the
 *      box when the extension is installed; no code runs). This is the primary
 *      mechanism and what VS Code honours for Marketplace-distributed MCP.
 *   2. Runtime API  — via `vscode.mcp.registerMcpServer(...)` below. Provided
 *      as a fallback / explicit activation path, and to surface the bundle
 *      paths and settings (EAB_TOOL_PATH) to the user.
 *
 * The bundled MCP server runs locally over stdio and launches `eab_tools.exe`.
 * Assets (images / fonts / audio / video / animations / flash) are converted
 * only after the mandatory two-step confirmation flow is approved.
 */

const SERVER_NAME = 'EAB MCP Server';

type VscodeMcp = { registerMcpServer?: (opts: unknown) => Promise<void> };
type McpApi = { mcp?: VscodeMcp };

/** Common installation roots where EVE Asset Builder may be installed. */
const COMMON_ROOTS = [
  (username: string) => `C:\\Users\\Public\\Documents`,
  (username: string) => `C:\\Users\\${username}\\Documents`,
  () => `C:\\Program Files`,
  () => `C:\\Program Files (x86)`,
];

async function pathExists(candidate: string): Promise<boolean> {
  try {
    await access(candidate, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

/** Scan a root directory for `<root>/EVE Asset Builder <ver>/tools/eab_tools.exe`. */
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

/** Discover all installed `eab_tools.exe` executables, newest-looking first. */
async function discoverEabToolPaths(): Promise<string[]> {
  const username = os.userInfo().username || process.env.USERNAME || 'User';
  const allHits = new Set<string>();

  for (const rootFactory of COMMON_ROOTS) {
    const root = rootFactory(username);
    for (const candidate of await scanForExecutables(root)) {
      allHits.add(candidate);
    }
  }

  // Sort so higher versions come first: "EVE Asset Builder 2.0.0" before "1.5.0".
  const normalized = Array.from(allHits).map((p) => p.replaceAll('/', '\\'));
  normalized.sort((left, right) => {
    const verMatch = (s: string) => s.match(/\d+(?:\.\d+)+/)?.[0] ?? '';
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
function buildEnv(context: vscode.ExtensionContext): { env: Record<string, string>; configuredPath: string } {
  const serverDir = vscode.Uri.joinPath(context.extensionUri, 'server');
  const specPath = vscode.Uri.joinPath(serverDir, 'EAB_mcp_data.json');

  const config = vscode.workspace.getConfiguration('eabMCP');
  const configuredPath = config.get<string>('eabToolPath', '').trim();
  const env: Record<string, string> = { EAB_MCP_SPEC: specPath.fsPath };
  if (configuredPath) {
    env.EAB_TOOLS_PATH = configuredPath;
  }

  // Optional override of the spec file from settings.
  const customSpec = config.get<string>('specPath', '').trim();
  if (customSpec) {
    env.EAB_MCP_SPEC = customSpec;
  }
  return { env, configuredPath };
}

/** Persist the chosen path into the setting and the live env object. */
async function saveEabToolPath(env: Record<string, string>, path: string): Promise<void> {
  if (path) {
    await vscode.workspace.getConfiguration('eabMCP').update('eabToolPath', path, vscode.ConfigurationTarget.Global);
    env.EAB_TOOLS_PATH = path;
  } else {
    await vscode.workspace.getConfiguration('eabMCP').update('eabToolPath', '', vscode.ConfigurationTarget.Global);
    delete env.EAB_TOOLS_PATH;
  }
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
async function chooseEabToolPath(env: Record<string, string>, configuredPath: string): Promise<string | undefined> {
  const discovered = await discoverEabToolPaths();

  const items: vscode.QuickPickItem[] = discovered.map((p) => ({
    label: `$(file-binary) ${p}`,
    description: 'Discovered installation',
    detail: p,
  }));

  let currentMarker = '';
  if (configuredPath) {
    currentMarker = `(current: ${configuredPath}) `;
  }
  items.push(
    {
      label: '$(file) Browse for eab_tools.exe...',
      description: 'Open a file picker',
      alwaysShow: true,
    },
    {
      label: '$(pencil) Type the path manually...',
      description: `${currentMarker}Paste or enter the full path`,
      alwaysShow: true,
    },
    {
      label: '$(x) Clear EAB_TOOLS_PATH',
      description: 'Use runtime auto-discovery',
      alwaysShow: true,
    },
  );

  const picked = await vscode.window.showQuickPick(items, {
    placeHolder:
      discovered.length > 0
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
    const options: vscode.InputBoxOptions = {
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

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const serverDir = vscode.Uri.joinPath(context.extensionUri, 'server');
  const entryPoint = vscode.Uri.joinPath(serverDir, 'dist/index.js');

  let { env, configuredPath } = buildEnv(context);

  // On startup, auto-discover eab_tools.exe installs and let the user pick one
  // from a dropdown — mirroring how CMake lists available toolchains.
  const chosen = await chooseEabToolPath(env, configuredPath);
  if (chosen !== undefined) {
    await saveEabToolPath(env, chosen);
    configuredPath = chosen;
  }

  // Attempt runtime registration via the VS Code MCP client API.
  // Not all VS Code builds expose vscode.mcp; when absent, the declarative
  // `contributes.mcp` entry already covers registration, so we just skip.
  const mcpApi = (vscode as unknown as McpApi).mcp;
  if (mcpApi?.registerMcpServer) {
    try {
      await mcpApi.registerMcpServer({
        name: SERVER_NAME,
        command: 'node',
        args: [entryPoint.fsPath],
        env,
      });
    } catch (err) {
      console.warn(`[EAB MCP] Runtime MCP registration failed (declarative entry still applies): ${String(err)}`);
    }
  }

  // Command-palette command: pick / input the path to eab_tools.exe and set
  // the EAB_TOOLS_PATH environment variable (persisted via the eabMCP.eabToolPath setting).
  const inputToolPathCmd = vscode.commands.registerCommand('eabMCP.inputToolPath', async () => {
    const { env: freshEnv, configuredPath: freshPath } = buildEnv(context);
    env = freshEnv;
    const chosenPath = await chooseEabToolPath(env, freshPath);
    if (chosenPath === undefined) {
      return;
    }
    await saveEabToolPath(env, chosenPath);
    if (chosenPath) {
      void vscode.window.showInformationMessage(`EAB_TOOLS_PATH set to: ${chosenPath}`);
    } else {
      void vscode.window.showInformationMessage('EAB_TOOLS_PATH cleared. The server will auto-discover eab_tools.exe at runtime.');
    }
  });
  context.subscriptions.push(inputToolPathCmd);

  // Provide a command to add/verify the MCP server configuration manually.
  const registerCmd = vscode.commands.registerCommand('eabMCP.registerServer', async () => {
    if (mcpApi?.registerMcpServer) {
      await mcpApi.registerMcpServer({ name: SERVER_NAME, command: 'node', args: [entryPoint.fsPath], env });
      void vscode.window.showInformationMessage('EAB MCP server registered.');
    } else {
      const chosen = await vscode.window.showInformationMessage(
        'This VS Code build does not expose the MCP client API. Use the built-in MCP configuration instead.',
        'Open MCP Configuration',
      );
      if (chosen) {
        await vscode.commands.executeCommand('workbench.action.openGlobalSettings');
      }
    }
  });
  context.subscriptions.push(registerCmd);

  // Diagnostic command: inspect resolved bundle paths.
  const infoCmd = vscode.commands.registerCommand('eabMCP.showInfo', async () => {
    const msg = [
      `EAB MCP Server extension`,
      `Entry point : ${entryPoint.fsPath}`,
      `Spec file   : ${vscode.Uri.joinPath(serverDir, 'EAB_mcp_data.json').fsPath}`,
      `EAB_TOOLS_PATH: ${env.EAB_TOOLS_PATH ?? '(auto-discovered at runtime)'}`,
    ].join('\n');
    await vscode.window.showInformationMessage(msg, { modal: true });
  });
  context.subscriptions.push(infoCmd);
}

export function deactivate(): void {
  // No explicit cleanup required; the stdio server process is managed by VS Code.
}
