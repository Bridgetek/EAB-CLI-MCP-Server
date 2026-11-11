# Change Log

All notable changes to the **EAB MCP Server** VS Code extension.

## [0.0.14] - 2026-11-11

### Added
- **EAB 4.6+ support** — the extension now ships two specs (`server/EAB_mcp_data.json` for EAB ≤ 4.5 and `server/EAB_mcp_data_for_EAB4.6.0.json` for EAB 4.6+) and auto-selects the one matching the installed `eab_tools.exe` (chip-generation CLI: `bt82x` / `bt81x` / `bt88x` / `ft81x` / `ft80x`).
- `eabMCP.specPath` accepts any `EAB_mcp_data*.json`; leave it empty to auto-select.
- **Auto-install / update EAB** — new `check_eab_installation` and `install_eab_cli` tools download EAB from [Bridgetek/EAB-CLI](https://github.com/Bridgetek/EAB-CLI) into `%LOCALAPPDATA%\EAB-CLI` when `eab_tools.exe` is missing or outdated (`confirm: true` required). The managed folder is auto-discovered.
- New `eab://install` resource, `eab-install` prompt and `eab-workflow-install-eab` workflow.
- `EAB_CLI_INSTALL_DIR` and `EAB_GITHUB_TOKEN` environment variables.

### Changed
- Spec resolution order: `EAB_MCP_SPEC` / `--spec` → detected CLI flavour → legacy spec.
- **Runtime version switching** — when a request resolves to an `eab_tools.exe` of another EAB version, the server reloads the matching spec and continues without a restart. An explicit `EAB_MCP_SPEC` / `--spec` is never auto-switched.
- When several `eab_tools.exe` builds are installed, responses list `candidates` (path, version, flavour, managed) instead of guessing.

### Fixed
- CLI flavour detection misclassified EAB 4.6 builds as legacy, because their top-level `--help` still lists the `82x` / `pre82x` commands. Detection now probes whether the legacy chip-group token is actually accepted.
- Tool responses include a `cliVersionWarning` when the loaded spec and the CLI disagree and the spec could not be switched.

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
