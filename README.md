# Bridgetek Eve Asset Builder (EAB) MCP Server

A **Model Context Protocol (MCP)** server that lets AI agents drive **Bridgetek EAB Tools** (`eab_tools.exe`) to convert, compress, validate and program EVE graphics assets — images, fonts, audio, video, GIF animations, raw pixel buffers and SPI flash images. Supports BT82X and legacy (`pre82x`) chips.

The server exposes typed per-command tools (`eab_*`), a natural-language assistant (`eab` / `ask_eab`), resources, prompt templates, workflows and sampling — all behind a **mandatory user-confirmation flow** before any CLI command runs.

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
- **Spec-driven** — tools, messages and the command catalog all live in `EAB_mcp_data.json`
- **Safe by default** — every execution needs `prepare` → `execute_eab_tool_call` with `confirm: true`

## License

MIT
