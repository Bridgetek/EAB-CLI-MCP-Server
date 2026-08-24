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
exports.MCP_SERVER_KEY = void 0;
exports.userMcpJsonPath = userMcpJsonPath;
exports.readUserMcpJson = readUserMcpJson;
exports.writeUserMcpJsonServer = writeUserMcpJsonServer;
exports.syncUserMcpJson = syncUserMcpJson;
const vscode = __importStar(require("vscode"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_os_1 = __importDefault(require("node:os"));
/**
 * Helpers for reading and writing VS Code's user-level `mcp.json` so the
 * extension can keep an `eab-tools` MCP server entry in sync with the user's
 * settings — without requiring the end user to hand-edit `mcp.json`.
 *
 * VS Code stores the user MCP configuration at:
 *   Windows : %APPDATA%\Code\User\mcp.json
 *   macOS   : ~/Library/Application Support/Code/User/mcp.json
 *   Linux   : ~/.config/Code/User/mcp.json
 */
/** Server key used inside mcp.json (mirrors `name`-style identifier, lowercase). */
exports.MCP_SERVER_KEY = 'eab-tools';
/** Resolve the absolute path to the user-level `mcp.json`. */
function userMcpJsonPath() {
    if (process.platform === 'win32') {
        const appData = process.env.APPDATA ?? (0, node_path_1.join)(node_os_1.default.homedir(), 'AppData', 'Roaming');
        return (0, node_path_1.join)(appData, 'Code', 'User', 'mcp.json');
    }
    if (process.platform === 'darwin') {
        return (0, node_path_1.join)(node_os_1.default.homedir(), 'Library', 'Application Support', 'Code', 'User', 'mcp.json');
    }
    return (0, node_path_1.join)(node_os_1.default.homedir(), '.config', 'Code', 'User', 'mcp.json');
}
/** Read and parse the user mcp.json; returns undefined when absent/invalid. */
function readUserMcpJson() {
    const file = userMcpJsonPath();
    if (!(0, node_fs_1.existsSync)(file)) {
        return undefined;
    }
    try {
        const raw = (0, node_fs_1.readFileSync)(file, 'utf8');
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
            return undefined;
        }
        return parsed;
    }
    catch {
        return undefined;
    }
}
/**
 * Set (or remove) the `eab-tools` entry in the user mcp.json and write it back.
 * Pass `undefined` for `serverDef` to remove the entry entirely.
 * Returns the resulting mcp.json path on success, or throws on write failure.
 */
function writeUserMcpJsonServer(serverDef) {
    const file = userMcpJsonPath();
    const store = readUserMcpJson() ?? { servers: {}, inputs: [] };
    if (!store.servers || typeof store.servers !== 'object') {
        store.servers = {};
    }
    if (!Array.isArray(store.inputs)) {
        store.inputs = [];
    }
    if (serverDef === undefined) {
        delete store.servers[exports.MCP_SERVER_KEY];
    }
    else {
        store.servers[exports.MCP_SERVER_KEY] = serverDef;
    }
    (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(file), { recursive: true });
    // Write with tab indentation to match VS Code's own mcp.json formatting.
    (0, node_fs_1.writeFileSync)(file, `${JSON.stringify(store, null, '\t')}\n`, 'utf8');
    return file;
}
/**
 * Build the MCP stdio server definition that points at the extension's bundled
 * server (server/dist/index.js) with the spec + EAB_TOOLS_PATH env, and writes
 * it into the user mcp.json. Returns the written file path.
 */
async function syncUserMcpJson(context, eabToolPath, enabled) {
    const serverDir = vscode.Uri.joinPath(context.extensionUri, 'server').fsPath;
    const entryPoint = (0, node_path_1.join)(serverDir, 'dist', 'index.js');
    const specPath = (0, node_path_1.join)(serverDir, 'EAB_mcp_data.json');
    const env = { EAB_MCP_SPEC: specPath };
    if (eabToolPath) {
        env.EAB_TOOLS_PATH = eabToolPath;
    }
    const def = enabled
        ? {
            type: 'stdio',
            command: process.execPath, // use the editor's bundled Node.js
            args: [entryPoint],
            env,
            enabled: true,
        }
        : undefined;
    return writeUserMcpJsonServer(def);
}
//# sourceMappingURL=mcpJson.js.map