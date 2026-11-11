# Bridgetek Eve Asset Builder (EAB) MCP Server

A **Model Context Protocol (MCP)** server that lets AI agents drive **Bridgetek EAB Tools** (`eab_tools.exe`) to convert, compress, validate and program EVE graphics assets — images, fonts, audio, video, GIF animations, raw pixel buffers and SPI flash images.

Supports **EAB 4.6+** (chip-generation CLI: `bt82x` / `bt81x` / `bt88x` / `ft81x` / `ft80x`) and **EAB ≤ 4.5** (chip-group CLI: `82x` / `pre82x`) from one server. The matching spec is selected automatically from the installed `eab_tools.exe`.

The server exposes typed per-command tools (`eab_*`), a natural-language assistant (`eab` / `ask_eab`), resources, prompt templates, workflows and sampling — all behind a **mandatory user-confirmation flow** before any CLI command runs.

## EAB version support

| EAB version | CLI chip tokens | Spec file |
|---|---|---|
| **4.6+** | `bt82x`, `bt81x`, `bt88x`, `ft81x`, `ft80x` | `EAB_mcp_data_for_EAB4.6.0.json` |
| **≤ 4.5** | `82x`, `pre82x` | `EAB_mcp_data.json` |

The server picks the spec that matches the installed CLI:

1. `EAB_MCP_SPEC` env var or `--spec <path>` — explicit, always wins and is never auto-switched.
2. Otherwise the flavour of the resolved `eab_tools.exe` (from `EAB_TOOLS_PATH`, the managed install folder, or auto-discovered) is detected by probing whether the legacy `82x` chip-group token is still accepted.
3. Otherwise the legacy spec is used.

When a request resolves to a different EAB version than the loaded spec — after `install_eab_cli` downloaded a newer build, or when the caller passes another installed version as `EAB_TOOL_PATH` — the server reloads the matching spec and continues, without a restart. If it cannot (explicit spec, or no matching spec file), the response carries a `cliVersionWarning`. Read `eab://server` to see the active spec, its flavour and the reason it was chosen.

When several `eab_tools.exe` builds are installed, the server lists them as `candidates` (path, version, flavour, managed) and asks the caller to pick one instead of guessing.

## Auto-install EAB

When `eab_tools.exe` is missing (or outdated), the server can download EAB for the user from the official command-line distribution repository, [Bridgetek/EAB-CLI](https://github.com/Bridgetek/EAB-CLI):

- `check_eab_installation` — reports the managed install, every discovered `eab_tools.exe`, and whether a newer `Bridgetek/EAB-CLI` build exists.
- `install_eab_cli` — returns an install plan; with `confirm: true` it downloads the repository zipball and unpacks `eab_tools.exe`, `exts/` and `dependencies/` into `%LOCALAPPDATA%\EAB-CLI` (override with `EAB_CLI_INSTALL_DIR`).

That folder is part of the normal `eab_tools.exe` discovery, so the new build is picked up automatically. `Bridgetek/EAB-CLI` is private — set `EAB_GITHUB_TOKEN` (or `GITHUB_TOKEN` / `GH_TOKEN`, or run `gh auth login`) so the server can download it. See `eab://install` and the `eab-install` prompt.

## Read the docs

Detailed documentation lives in each distribution's README:

| Distribution | Readme | Install / Run |
|---|---|---|
| **npm package** | [`public/npm/README.md`](public/npm/README.md) | `npm install @bridgetek/eab-mcp-server` |
| **VS Code extension (VSIX)** | [`public/vscode/README.md`](public/vscode/README.md) | Install from the VS Code Marketplace |
| **Run from source** | [`src/README.md`](src/README.md) | `cd src && npm install && npm run build && node dist/index.js` |

## Quick start (source)

```bash
cd src
npm install
npm run build
npx @modelcontextprotocol/inspector node dist/index.js
```

Then register `node dist/index.js` in your MCP client — see the npm package README for the full MCP client configuration list.

## Highlights

- **Typed tools** — one MCP tool per command (`eab_img_cvt`, `eab_font`, `eab_flash_prog`, …) with a `chip_gen` selector
- **Natural language** — `eab`, `ask_eab`, `suggest_eab_command`, `explain_eab_command`
- **Spec-driven** — tools, messages and the command catalog all live in `EAB_mcp_data*.json` (one spec per supported EAB version)
- **Safe by default** — every execution needs `prepare` → `execute_eab_tool_call` with `confirm: true`

## License

MIT
