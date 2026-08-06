# EAB MCP Server (Source)

A Node.js/TypeScript MCP server that wraps `eab_tools.exe` for AI-agent-safe execution.

It loads command metadata from `EAB_mcp_data.json`, exposes **typed per-command tools**, a **natural-language assistant** (inspired by the BT820 MCP server).

## Architecture

```
EAB_mcp_data.json  ← single spec file: server, skills, tools, messages, outputs, catalog
src/script/
  spec.ts           ← loads/validates the spec + message formatter
  catalog.ts        ← catalog commands (from spec), command groups, CLI arg builder
  toolRegistry.ts   ← generates one typed MCP tool per command group (config-driven)
  nl.ts             ← natural-language search / intent / explain / recommend
  pathResolver.ts   ← CLI executable discovery + validation
  messages.ts       ← activity log + pending-request persistence
  types.ts
  index.ts          ← generic engine: reads the spec and publishes tools
```

Run with a different spec to boot a different server: `node scripts/list-tools.mjs --spec <path>` or `EAB_MCP_SPEC=<path> node src/dist/index.js`.

## What it provides

- **Typed tools per command** — every EAB command gets its own MCP tool with a JSON schema derived from `catalog.commands` in `EAB_mcp_data.json` (option names, types, enums, defaults, required). Typed tools NEVER run the CLI directly: they return a preview + `requestId`, and execution always requires a final user confirmation.
- **Mandatory confirmation flow** — prepare → (optional) `update_eab_tool_call` to add/remove/change options → `execute_eab_tool_call` with `confirm=true` to actually run `eab_tools.exe`.
- **Natural language (like BT820 MCP)** — `ask_eab` answers task questions by scoring the catalog; `suggest_eab_command` maps a sentence to the right tool; `explain_eab_command` and `find_relevant_eab_tool` provide reference/recommendations.
- **Generic tools** — `list_eab_catalog`, `prepare_eab_tool_call` (preview + confirmation request), `update_eab_tool_call` (edit options of a pending request), `execute_eab_tool_call` (run only after explicit confirmation).
- **Path discovery/validation** for `eab_tools.exe` (`script/pathResolver.ts`).
- **Message + pending-request persistence** (`script/messages.ts`).

## MCP tools

### Generic

- `list_eab_catalog`
- `prepare_eab_tool_call`
- `update_eab_tool_call`
- `execute_eab_tool_call`

### Typed per-command (`eab_<command>`)

`eab_animation`, `eab_audio`, `eab_bin2c`, `eab_compress`, `eab_disassembler`, `eab_flash_gen`, `eab_flash_prog`, `eab_font`, `eab_font_encode`, `eab_font_info`, `eab_fwtouch`, `eab_img_cvt`, `eab_img_val`, `eab_jpeg_optimize`, `eab_raw_viewer`, `eab_video`

Chip-specific commands expose a `chip_gen` selector (`82x` / `pre82x`); legacy "Both" commands (`compress`, `bin2c`, `font_info`) do not.

### Natural language

- `ask_eab` — natural-language question → matched commands with scores, required flags, examples
- `explain_eab_command` — full reference for one command (options, defaults, example invocation)
- `find_relevant_eab_tool` — recommend the best command for a task
- `suggest_eab_command` — turn a sentence into a concrete command + recommended MCP tool

## Run locally

1. Install dependencies:
   - `npm install`
2. Build:
   - `npm run build`
3. Start server (stdio transport):
   - `npm start`

## Notes

- `eab_tools.exe` path can be provided directly, or auto-discovered from common Windows install locations.
- Generated typed tools accept option keys in snake_case (`output_dir`) or exact flag form (`output-dir`); both are normalized internally.
