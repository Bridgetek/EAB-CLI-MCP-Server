# Change Log

All notable changes to the **EAB MCP Server** VS Code extension.

## [0.0.1] - 2026-08-06

### Added
- Initial VS Code extension packaging of the EAB MCP server.
- Declarative MCP registration via `contributes.mcp`.
- Runtime MCP registration fallback via the VS Code MCP client API (`vscode.mcp`).
- Commands: `eabMCP.registerServer`, `eabMCP.showInfo`.
- Settings: `eabMCP.eabToolPath`, `eabMCP.specPath`.
- Self-contained bundling of the MCP server and `@modelcontextprotocol/sdk`.

### Features carried from the embedded server (spec 0.0.1)
- Typed per-command MCP tools for every EAB command (BT82X + legacy).
- Natural-language tools: `ask_eab`, `suggest_eab_command`, `explain_eab_command`, `find_relevant_eab_tool`.
- Mandatory two-step confirmation before executing `eab_tools.exe`.

[0.0.1]: https://github.com/BridgetekChip/EAB_MCP_Server/releases/tag/v0.0.1
