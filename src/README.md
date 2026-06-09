# EAB MCP Server (Source)

A small Node.js/TypeScript MCP server that wraps `eab_tools.exe` for AI-agent-safe execution.

It loads command metadata from `generated_eab_tools_cli_reference.csv`, exposes MCP tools for listing and running commands, and logs activity to `messages.json`.

## What it provides

- Catalog loading for EAB CLI commands (`script/catalog.ts`)
- Path discovery/validation for `eab_tools.exe` (`script/pathResolver.ts`)
- Two-step execution flow:
  - `prepare_eab_tool_call` (validate + preview + confirmation request)
  - `execute_eab_tool_call` (run only after explicit confirmation)
- Message + pending-request persistence (`script/messages.ts`)

## MCP tools

- `list_eab_catalog`
- `prepare_eab_tool_call`
- `execute_eab_tool_call`

## Run locally

1. Install dependencies:
   - `npm install`
2. Build:
   - `npm run build`
3. Start server (stdio transport):
   - `npm start`

## Notes

- The server auto-creates `messages.json` if missing.
- `eab_tools.exe` path can be provided directly, or auto-discovered from common Windows install locations.
