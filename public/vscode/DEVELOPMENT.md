# Bridgetek EAB MCP Server Extension

**Bridgetek Eve Asset Builder (EAB) MCP server** packaged as a Visual Studio Code extension so it can be installed from the [VS Code Marketplace](https://marketplace.visualstudio.com/).

This extension provides a Model Context Protocol (MCP) server that lets AI agents drive **Bridgetek EAB Tools** (`eab_tools.exe`) to convert, validate, compress, inspect and program EVE assets (images, fonts, audio, video, GIF animations, raw pixel buffers, SPI flash images).

It is built on the spec-driven engine from `EAB-CLI-MCP-Server`: the `server/EAB_mcp_data*.json` specs define the server identity, the full command catalog, and every MCP tool — one spec per supported EAB version (EAB <= 4.5 and EAB 4.6+).

## Features

- **Typed per-command tools** — every EAB command is exposed as its own MCP tool (`eab_img_cvt`, `eab_font`, `eab_audio`, `eab_video`, `eab_flash_prog`, …) with a JSON schema generated from the catalog.
- **Natural-language assistant** — `ask_eab`, `suggest_eab_command`, `explain_eab_command` and `find_relevant_eab_tool` let an agent discover the right command from plain English.
- **Chip-selector** — supports both `82x` (BT82X) and `pre82x` (legacy) command families.
- **Mandatory confirmation flow** — `eab_*` tools never run directly. They return a preview + `requestId`; execution only happens through `execute_eab_tool_call` with `confirm=true` after the user approves. `update_eab_tool_call` lets you adjust options before running.
- **Fully self-contained** — the MCP server and the `@modelcontextprotocol/sdk` are bundled into the extension; no separate npm install needed.

## Requirements

- **VS Code 1.102.0 or newer** (for the built-in MCP client support).
- **Node.js 18+** on the user's machine (the bundled server runs locally via `node`).
- **Bridgetek EAB installed** on the machine — install from https://brtchip.com/eab/. The server auto-discovers `eab_tools.exe` under `C:\Users\Public\Documents\EVE Asset Builder\<version>\tools\eab_tools.exe`, or you can set a path in the settings below.

## Getting started

1. Install this extension from the Marketplace (or `code --install-extension bridgetek-eab-mcp-server-extension-0.0.14.vsix` for a local build).
2. Reload / enable the MCP server in your MCP client (VS Code Copilot, Cursor, Claude Code, Cline, …). With VS Code, the server is registered via `contributes.mcp` automatically; you may need to confirm/trust it the first time.
3. Ask your agent questions like:
   - *"List the available EAB tools."*
   - *"Convert image.png to RGB565 for BT82X."*
   - *"Build a font from my TTF file."*
   - *"Program this flash image onto the SPI flash."*

## Settings

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `eabMCP.eabToolPath` | string | `""` | Absolute path to `eab_tools.exe`. When empty, the server auto-discovers it. |
| `eabMCP.specPath` | string | `""` | Optional path to an alternative `EAB_mcp_data*.json` spec. Empty = auto-select from the installed `eab_tools.exe`. |
| `eabMCP.httpEnabled` | boolean | `true` | Start a local **Streamable HTTP MCP server** when VS Code launches, at `http://127.0.0.1:<httpPort>/mcp`, so Codex / other MCP clients can connect without auth on the loopback interface. |
| `eabMCP.httpPort` | number | `8397` | Port used by the local Streamable HTTP MCP server. |
| `eabMCP.autoRegisterCodex` | boolean | `true` | On activation, automatically append the EAB MCP entry to Codex's `~/.codex/config.toml` using `node:fs` (idempotent) — no Codex CLI required. |

## Registration

The EAB MCP server is registered **by this extension itself** via the standard
VS Code MCP mechanisms — there is **no need to create or edit `mcp.json`**:

- **Provider** — the extension declares `contributes.mcpServerDefinitionProviders`
  in its manifest and registers the server with
  `vscode.lm.registerMcpServerDefinitionProvider` in `src/extension.ts`, so it is
  listed in **MCP: List Servers** and started by VS Code on demand. The server is
  refreshed automatically when the `eab_tools.exe` path changes.

> **Note:** The older declarative `contributes.mcp` extension point (with
> `command`/`args`/`env`) was **removed from VS Code**. Using it makes VS Code
> silently ignore the server — it never appears in MCP: List Servers and can only
> be run manually with `node server/dist/index.js`.

## Using EAB with Codex (and other non-VS-Code MCP clients)

VS Code Copilot Chat — with **any** chat model, e.g. DeepSeek — sees the EAB
server automatically, because the extension registers it through VS Code's
Language Model API (`vscode.lm.registerMcpServerDefinitionProvider`).

Standalone MCP clients such as the **OpenAI Codex app / CLI** do **not** read
VS Code's MCP registry; they only discover servers from their own config
(`~/.codex/config.toml`). To close that gap, the extension **also hosts a local
Streamable HTTP MCP server** on every VS Code launch (see `eabMCP.httpEnabled`
/ `eabMCP.httpPort`, default `http://127.0.0.1:8397/mcp`). Codex then just
connects to that URL — no auth needed on the loopback interface.

Register Codex with the included script (one-liner on any machine):

```bash
# from public/vscode — run once on each machine
node scripts/setup-codex.mjs [--port 8397]
```

This writes:

```toml
[mcp_servers.eab]
url = "http://127.0.0.1:8397/mcp"
tool_timeout_sec = 120
```

The extension can also do this **automatically** on every VS Code launch, two
ways in parallel: it runs `codex mcp add eab --url http://127.0.0.1:<httpPort>/mcp`
through the Codex CLI, and it appends `[mcp_servers.eab]` to Codex's own
`config.toml` (`~/.codex/config.toml`) directly with `node:fs` (idempotent upsert
that preserves the rest of the file). See `eabMCP.autoRegisterCodex`. Every step
is logged to the **EAB MCP Codex** output channel — e.g. `codex mcp add successful`
and `registered eab mcp server with config.toml`. Manual re-run: command
**`EAB MCP server: Register with Codex`** or `node scripts/setup-codex.mjs`.

Then **restart Codex** (or start a new session) and verify with `codex mcp list`
or ask it to *"list the EAB tools"*. Uninstall with
`node scripts/setup-codex.mjs --remove`.

> **Requires VS Code to be running** with this extension (it hosts the HTTP
> server on launch). If you need EAB to work in Codex **without** VS Code,
> register the self-spawning stdio launcher instead:
> `node scripts/setup-codex.mjs --stdio` (optionally
> `--tool-path "C:\...\eab_tools.exe"`). That writes a `node` + launcher entry
> using `scripts/eab-mcp-launcher.mjs`, which resolves the newest installed
> extension bundle, the spec, and `eab_tools.exe` dynamically at launch.

> **Alternative zero-config bootstrap** — `scripts/eab-mcp-server.cmd` re-locates
> Node.js on every launch and can be referenced from `mcp_servers.<name>` config
> with `command = "cmd"` / `args = ["/d", "/s", "/c", "<abs path>"]`. Prefer it
> when the checked-out path has no spaces or when the Node.js location may change
> between runs; note `codex mcp add` should then receive the path without extra
> quoting.

## Extension commands

- **`eabMCP.inputToolPath`** — Pick / input the `eab_tools.exe` path (persists to settings and re-registers).
- **`eabMCP.restartHttpServer`** — Restart the local Streamable HTTP MCP server (Codex endpoint).
- **`eabMCP.registerWithCodex`** — Append/update the EAB entry in Codex's `config.toml` via `node:fs`.
- **`eabMCP.registerServer`** — (Re)register the MCP server through the VS Code MCP client API.
- **`eabMCP.showInfo`** — Show the resolved entry point, spec path, `EAB_TOOLS_PATH` and the HTTP bridge URL.

## Confirmation flow (safety)

All `eab_*` execution tools require an explicit, two-step confirmation before any command is run against `eab_tools.exe`:

1. **Prepare** — the tool returns a preview, `requestId` and the resolved `options`.
2. **Update (optional)** — adjust `options`.
3. **Execute** — only `execute_eab_tool_call` with `confirm=true` invokes the CLI.

This prevents an agent from silently running destructive flash operations (erase / program / verify).

## Development

```bash
# From public/vscode
npm install
npm run compile          # build extension.ts -> out/
npm run bundle:server    # bundle MCP server -> server/dist/index.js + server/EAB_mcp_data*.json
npm run package          # produce bridgetek-eab-mcp-server-extension-0.0.14.vsix under public-vsix/
code --install-extension public-vsix/bridgetek-eab-mcp-server-extension-0.0.14.vsix --force #install the package to vscode
```

## License

[MIT](LICENSE)

## Release notes

See [CHANGELOG.md](CHANGELOG.md).
