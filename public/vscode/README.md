# Bridgetek EAB MCP Server Extension

**Bridgetek Eve Asset Builder (EAB) MCP server** packaged as a Visual Studio Code extension so it can be installed from the [VS Code Marketplace](https://marketplace.visualstudio.com/).

This extension provides a Model Context Protocol (MCP) server that lets AI agents drive **Bridgetek EAB Tools** (`eab_tools.exe`) to convert, validate, compress, inspect and program EVE assets (images, fonts, audio, video, GIF animations, raw pixel buffers, SPI flash images).

It is built on the spec-driven engine from `EAB-CLI-MCP-Server`: a single `server/EAB_mcp_data.json` defines the server identity, the full command catalog, and every MCP tool.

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

1. Install this extension from the Marketplace (or `code --install-extension bridgetek-eab-mcp-server-extension-0.0.1.vsix` for a local build).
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
| `eabMCP.specPath` | string | `""` | Optional path to an alternative `EAB_mcp_data.json` spec. |

## Extension commands

- **`eabMCP.registerServer`** — (Re)register the MCP server through the VS Code MCP client API.
- **`eabMCP.showInfo`** — Show the resolved entry point, spec path and `EAB_TOOL_PATH`.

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
npm run bundle:server    # bundle MCP server -> server/dist/index.js + server/EAB_mcp_data.json
npm run package          # produce bridgetek-eab-mcp-server-extension-0.0.1.vsix under public-vsix/
```

## Publishing to the VS Code Marketplace

1. Create a publisher at https://marketplace.visualstudio.com/manage and obtain a **Personal Access Token** (scope `Marketplace > Manage`).
2. `npx @vscode/vsce login <your-publisher>`
3. `npm run publish` (or `npx @vscode/vsce publish`).
4. The extension appears at `https://marketplace.visualstudio.com/items?itemName=<publisher>.eab-mcp-server`.

> Important: VS Code Marketplace only accepts *extensions*. This repo packages the MCP server *as* an extension — that is the supported mechanism for distributing an MCP server through Marketplace. Microsoft's MCP extension support gives Marketplace-distributed extensions the ability to declare MCP servers; note that this capability is evolving and may require approval/trust on the client side.

## License

[MIT](LICENSE)

## Release notes

See [CHANGELOG.md](CHANGELOG.md).
