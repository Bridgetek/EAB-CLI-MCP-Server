# Bridgetek EAB MCP Server Extension

**Bridgetek Eve Asset Builder (EAB) MCP server** as a Visual Studio Code extension — a Model Context Protocol (MCP) server that lets AI agents drive **Bridgetek EAB Tools** (`eab_tools.exe`) to convert, compress, validate and program EVE graphics assets (images, fonts, audio, video, GIF animations, raw pixel buffers, SPI flash images).

It exposes typed per-command tools (`eab_*`), a natural-language assistant (the mandatory `eab` routing tool), Server Instructions, resources, prompt templates, workflows and sampling — all backed by a **mandatory user-confirmation flow** before any `eab_tools.exe` command runs.

This is one of three distributions of the same server — also available as an **npm package** and to **run from source code** (see `public/npm/README.md` and the repo-root `README.md`).

Github: https://github.com/BridgetekChip/EAB-CLI-MCP-Server

## Quick Start

1. Install the extension from the **VS Code Marketplace** (or locally with `code --install-extension <path>.vsix`).
2. Open the **Command Palette** (`Ctrl+Shift+P`) and run **`EAB MCP Server: Input eab_tools.exe`** to select a detected EAB installation or enter the full path to `eab_tools.exe`.
3. **Reload Window** to start the MCP server.
4. Ask your agent (e.g. in Copilot Chat):

   - *"List the available EAB tools."*
   - *"Convert image.png to RGB565 for BT82X."*
   - *"Build a font from my TTF file."*
   - *"Program this flash image onto the SPI flash."*

**Requirements:** Bridgetek EAB installed from https://brtchip.com/eab/ (or provide the path to `eab_tools.exe`). The server auto-discovers `eab_tools.exe` under `C:\Users\Public\Documents\EVE Asset Builder\<version>\tools\eab_tools.exe`.

**No EAB installed?** Ask the agent to install it: `check_eab_installation` reports the local state, and `install_eab_cli` downloads EAB from [Bridgetek/EAB-CLI](https://github.com/Bridgetek/EAB-CLI) into `%LOCALAPPDATA%\EAB-CLI` (call it with `confirm: true` after approving). That repository is private, so set `EAB_GITHUB_TOKEN` (or `GITHUB_TOKEN` / `GH_TOKEN`, or run `gh auth login`) so the download can authenticate.

**EAB version support:** the extension ships two specs and picks the one matching your installed CLI — `EAB_mcp_data_for_EAB4.6.0.json` for EAB 4.6+ (chip tokens `bt82x` / `bt81x` / `bt88x` / `ft81x` / `ft80x`) and `EAB_mcp_data.json` for EAB ≤ 4.5 (chip groups `82x` / `pre82x`). Set `eabMCP.specPath` to override.

## Usage Examples

> Typed `eab_*` tools **never run the CLI directly** — they return a preview + `requestId`. Execution requires an explicit final confirmation via `execute_eab_tool_call` with `confirm: true`.

- **Find the right command** — call `eab` (or `ask_eab`) with `query = "convert an image to RGB565"`; it returns `img_cvt` as the best match, with required flags and an example invocation.
- **Convert an image** — call `eab_img_cvt` with `{ "input": "assets/logo.png", "output_dir": "./out", "format": "RGB565", "chip_gen": "bt82x" }` → get a `requestId`; adjust options with `update_eab_tool_call` if needed; then `execute_eab_tool_call` with `{ "requestId": "...", "confirm": true }`.
- **Build a font** — `eab_font` with the TTF/OTF path and an output folder.
- **Program SPI flash** — `eab_flash_gen` / `eab_flash_prog` (always gated behind confirmation — never auto-run).
- **Compress assets** — `eab_compress` (zlib / zopfli) — a shared command with no `chip_gen`.
- **Explain a command** — `explain_eab_command` with `command = "img_cvt"` returns the chip, every option and an example invocation.

## MCP Client configuration (full list)

The extension registers the EAB MCP server **automatically** — no `mcp.json` editing needed. Depending on the client:

| Client | How to connect |
|---|---|
| **VS Code / Copilot Chat** | **Automatic.** The extension registers the server via `mcpServerDefinitionProviders`; it appears in **MCP: List Servers** and is started on demand. Just **Reload Window** after installing and (if prompted) trust/enable the server. |
| **Codex (app / CLI)** | **Automatic + HTTP.** On every VS Code launch the extension starts a local Streamable HTTP MCP server at `http://127.0.0.1:8397/mcp` and registers it with Codex (`codex mcp add` + `~/.codex/config.toml`). Restart Codex, then ask it to *"list the available eab tools"*. |
| **Other MCP clients (Cursor, Claude Code, Cline, Gemini CLI, Windsurf, …)** | Point them at the local HTTP endpoint `http://127.0.0.1:8397/mcp` (VS Code must be running with this extension), or use the **npm package** (`@bridgetek/eab-mcp-server`) for a standalone stdio server — see the npm package readme. |

Optional VS Code settings (`eabMCP.*`): `eabToolPath` (path to `eab_tools.exe`), `specPath` (alternative spec), `httpEnabled` / `httpPort` (Codex HTTP endpoint, default `8397`), `autoRegisterCodex`. The managed install folder `%LOCALAPPDATA%\EAB-CLI` (written by `install_eab_cli`) is also auto-discovered.

## License

[MIT](LICENSE)
