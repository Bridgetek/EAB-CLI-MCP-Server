# Bridgetek Eve Asset Builder MCP Server

Bridgetek Eve Asset Builder MCP Server is a Model Context Protocol (MCP) server for Bridgetek Eve Asset Builder / EAB Tools. It exposes EAB CLI capabilities to MCP-compatible assistants through a local Node.js process.

## What is Bridgetek Eve Asset Builder MCP Server?

It is a bridge between MCP clients and Bridgetek Eve Asset Builder command-line tooling.

Instead of implementing one MCP tool manually for every CLI command, the server loads tool definitions from the project reference and publishes them automatically.

This helps with:

- discovering available EAB commands from AI assistants
- running conversion/compression workflows
- generating firmware-friendly artifacts
- supporting EAB 4.6+ (`bt82x` / `bt81x` / `bt88x` / `ft81x` / `ft80x`) and EAB <= 4.5 (`82x` / `pre82x`) from one MCP server

## Distribution

The same server is distributed in three ways — pick whichever fits your setup:

| Distribution | Install | Readme |
|---|---|---|
| **Run from source** (this page) | Clone the repo, `npm run build` in `src/`, then `node src/dist/index.js` | `README.md` (you are here) |
| **npm package** | `npm install @bridgetek/eab-mcp-server` | [public/npm/README.md](public/npm/README.md) |
| **VS Code extension (VSIX)** | Install from the VS Code Marketplace | [public/vscode/README.md](public/vscode/README.md) |

This page documents running the **Node.js MCP server directly from the source code**. For the packaged distributions (npm package, VS Code extension), see the two readmes linked above.

## Core Features

- **Typed per-command tools** — every EAB command is published as its own MCP tool (`eab_*`) with JSON data from the spec (option names, types, enums, defaults, required flags)
- **Natural-language assistant** (BT820-MCP style) — `ask_eab`, `suggest_eab_command`, `explain_eab_command` and `find_relevant_eab_tool` let agents discover the right command from a plain-English request
- Support for both CLI flavours through a `chip_gen` selector: EAB 4.6+ chip tokens (`bt82x` / `bt81x` / `bt88x` / `ft81x` / `ft80x`) and EAB <= 4.5 chip groups (`82x` / `pre82x`)
- Input binding from structured arguments (snake_case) to CLI flags / positionals
- **Mandatory confirmation flow** — every tool always returns a preview + `requestId`; the CLI is only invoked through `execute_eab_tool_call` with `confirm=true` after the user approves. `update_eab_tool_call` lets you add / remove / change options before running
- **Spec-driven architecture** — server identity, skill names, tool names/descriptions/schemas, messages and output contracts all live in a spec file. The engine (`src/script`) is generic: a brand-new MCP server is just a new spec file (+ its own catalog CSV), no source changes
- **Multi-version support** — one spec per EAB CLI flavour, selected automatically from the installed `eab_tools.exe`
- Automatic path discovery / validation for `eab_tools.exe`

## EAB version support

| EAB version | CLI chip tokens | Spec file |
|---|---|---|
| **4.6+** | `bt82x`, `bt81x`, `bt88x`, `ft81x`, `ft80x` | `EAB_mcp_data_for_EAB4.6.0.json` |
| **≤ 4.5** | `82x`, `pre82x` | `EAB_mcp_data.json` |

Spec resolution order:

1. `EAB_MCP_SPEC` env var or `--spec <path>` — explicit, always wins and is never auto-switched.
2. At startup: the flavour of the resolved `eab_tools.exe` (from `EAB_TOOLS_PATH`, the managed install folder, or auto-discovered) is detected by probing whether the legacy `82x` chip-group token is still accepted.
3. Otherwise the legacy spec is used.

**Switching versions at runtime.** When a request resolves to an `eab_tools.exe` whose flavour differs from the loaded spec (for example right after `install_eab_cli` downloaded a newer EAB, or when the caller passes another installed version as `EAB_TOOL_PATH`), the server reloads the matching spec and continues — no restart needed. The switch updates the catalog, the typed `eab_*` tools, `tools/list`, the resources and the messages. `eab://server` reports the active spec, its flavour and the reason it was chosen.

If the spec cannot be switched (an explicit `EAB_MCP_SPEC` / `--spec`, or no spec file matches the detected flavour), the tool response carries a `cliVersionWarning` naming the spec to load.

> **EAB 4.6 CLI change:** the chip-group tokens `82x` / `pre82x` were replaced by per-generation tokens `bt82x` / `bt81x` / `bt88x` / `ft81x` / `ft80x`. `bt81x`, `bt88x`, `ft81x` and `ft80x` share one command family, so the same options apply to all four. Commands shared by every chip (`compress`, `bin2c`, `font_info`) take no chip token.

### Multiple EAB versions installed

When several `eab_tools.exe` builds are found, the server does not guess. The tool response returns `candidates` — each with `path`, `version`, `flavor` (`eab46` / `legacy` / `unknown`) and `managed` (true for the folder `install_eab_cli` maintains) — and asks the caller to pick one. Passing that path as `EAB_TOOL_PATH` switches the spec to match. Set `EAB_TOOLS_PATH` to make one build the default for every call.

## Install / update EAB automatically

The server can download EAB for the user from the official command-line distribution repository, [Bridgetek/EAB-CLI](https://github.com/Bridgetek/EAB-CLI), when `eab_tools.exe` is missing or outdated.

| Tool | Purpose |
|---|---|
| `check_eab_installation` | Report the managed install, every discovered `eab_tools.exe`, and whether a newer `Bridgetek/EAB-CLI` build exists |
| `install_eab_cli` | Download + unpack EAB into the managed install folder. Returns a plan only; `confirm: true` performs the download |

How it works:

1. `install_eab_cli` resolves the latest commit of `Bridgetek/EAB-CLI` (default branch `main`), downloads the repository zipball, and extracts `eab_tools.exe`, `exts/` and `dependencies/`.
2. The package is unpacked into `%LOCALAPPDATA%\EAB-CLI` (override with `EAB_CLI_INSTALL_DIR`) and recorded in `.eab-cli-install.json` (commit, version, install time).
3. That folder is part of the normal `eab_tools.exe` discovery, so the freshly installed build is picked up automatically — and the server switches to the spec matching its CLI flavour immediately, without a restart.
4. Re-running `install_eab_cli` updates an existing install; `force: true` reinstalls even when the commit already matches.

`Bridgetek/EAB-CLI` is a **private** repository, so a GitHub token with `repo` access is required. The server resolves it from `EAB_GITHUB_TOKEN`, `GITHUB_TOKEN`, `GH_TOKEN`, or `gh auth token` (in that order); the `token` tool argument overrides all of them.

```jsonc
// MCP client config with a token
{
  "command": "node",
  "args": ["dist/index.js"],
  "env": { "EAB_GITHUB_TOKEN": "<github-token>" }
}
```

`eab://install` exposes the current install state, and the `eab-install` prompt / `eab-workflow-install-eab` workflow walk an agent through check → approve → install.

## Quick Start

### 1) Get source code and install prerequisites

- Clone source from GitHub:

```bash
git clone github.com/BridgetekChip/EAB_MCP_Server.git
cd EAB_MCP_Server
```

- Install Bridgetek EAB from the official page: https://brtchip.com/eab/ — or let the server download it from [Bridgetek/EAB-CLI](https://github.com/Bridgetek/EAB-CLI) with the `install_eab_cli` tool (see [Install / update EAB automatically](#install--update-eab-automatically))
- Node.js 18+ recommended
- An MCP client (VS Code, Cursor, Claude Code, Cline, Codex, etc.)

### 2) Build source and verify server startup

From `src/`:

```bash
npm install
npm run build
```

After build, you should have `dist/index.js`.

To test the server:

```bash
npx @modelcontextprotocol/inspector node dist/index.js
```

### 3) Configure your local paths

Make sure your setup points to:

- the Node JS script under `dist/index.js`

You can set these values in your MCP client environment/settings.

### 4) Add the server to your MCP client

Use the snippets in [MCP Client configuration](#mcp-client-configuration).

### 5) Try a quick prompt

- `List EAB available tools`
- `Ask which tool converts an image for BT82X`
- `Convert image.png to RGB565 with the eab_img_cvt tool`
- `Explain the img_cvt command`

## Available Tools

The full CLI reference lives in the spec files — `EAB_mcp_data_for_EAB4.6.0.json` for EAB 4.6+ and `EAB_mcp_data.json` for EAB <= 4.5. The server auto-selects the matching spec from the installed `eab_tools.exe`. It exposes the catalog through the following tools:

### Generic tools

| Tool | Purpose |
|---|---|
| `list_eab_catalog` | List every command, target chip, and option loaded from the CSV |
| `prepare_eab_tool_call` | Validate `EAB_TOOL_PATH`, build a raw CLI preview, and create a confirmation request |
| `update_eab_tool_call` | Modify a pending request's options (add / change / remove) and re-preview before running |
| `execute_eab_tool_call` | Final gate — run a prepared request only after the user approves (`confirm: true`) |
| `check_eab_installation` | Report the managed EAB install, discovered `eab_tools.exe` paths, and whether a newer `Bridgetek/EAB-CLI` build is available |
| `install_eab_cli` | Download / update EAB from [Bridgetek/EAB-CLI](https://github.com/Bridgetek/EAB-CLI) into the managed install folder (`confirm: true` required) |

### Typed per-command tools (`eab_<command>`)

Each tool accepts structured options (snake_case keys), an optional `chip_gen` (`bt82x` / `bt81x` / `bt88x` / `ft81x` / `ft80x` on EAB 4.6+; `82x` / `pre82x` on EAB <= 4.5) and an optional `EAB_TOOL_PATH`. Typed tools **never run the CLI directly** — they return a preview + `requestId`, and execution always requires a final user confirmation.

| Tool | Command | Chips |
|---|---|---|
| `eab_animation` | Convert a GIF to an EVE ASTC animation asset | bt82x, bt81x family |
| `eab_audio` | Convert audio to an EVE-compatible format | bt82x, bt81x family |
| `eab_bin2c` | Convert a binary file to a C array source | Both (no `chip_gen`) |
| `eab_compress` | Compress/decompress assets (zlib / zopfli) | Both (no `chip_gen`) |
| `eab_disassembler` | Disassemble an EVE display-list binary | bt82x, bt81x family |
| `eab_flash_gen` | Pack assets into a single flash image | bt82x, bt81x family |
| `eab_flash_prog` | Program / verify / read SPI flash over USB | bt82x, bt81x family |
| `eab_font` | Convert a TTF/OTF font to an EVE font asset | bt82x, bt81x family |
| `eab_font_encode` | Encode text using a generated font map (JSON) | bt82x |
| `eab_font_info` | Read metadata from an EVE font file | Both (no `chip_gen`) |
| `eab_fwtouch` | Customize legacy touch firmware | bt81x family |
| `eab_img_cvt` | Convert an image to an EVE bitmap format | bt82x, bt81x family |
| `eab_img_val` | Validate image compatibility | bt82x, bt81x family |
| `eab_jpeg_optimize` | Re-encode a JPEG at a target quality | bt81x family |
| `eab_raw_viewer` | Visualize a raw pixel buffer (→ PNG) | bt82x, bt81x family |
| `eab_video` | Convert video to an EVE MJPEG stream | bt82x, bt81x family |

### Natural-language tools

| Tool | Purpose |
|---|---|
| `ask_eab` | Ask in plain English which EAB command to use; returns ranked matches with scores, required flags, examples, and a suggested next step |
| `suggest_eab_command` | Turn a sentence into a concrete command + the MCP tool to call |
| `explain_eab_command` | Full reference for one command: description, chip, every option, and an example invocation |
| `find_relevant_eab_tool` | Recommend the best command(s) for a task, with a reason |

## Usage Examples

> All examples assume the server is registered in your MCP client. Typed tools always return a **preview + `requestId`** and **never run the CLI directly**. Execution requires an explicit final confirmation through `execute_eab_tool_call`.

### Ask which tool to use (natural language)

`ask_eab` with `query = "convert an image to RGB565"` returns `img_cvt` as the best match, together with its required flags and an example invocation.

### Suggest a command from a sentence

`suggest_eab_command` with `request = "Convert this PNG to ARGB8 for BT82X"` suggests the `eab_img_cvt` tool and shows the exact command to run.

### Explain a command

`explain_eab_command` with `command = "img_cvt"` returns the chip token (`bt82x`), every option (flag, type, default, required), and the example invocation:

```text
eab_tools.exe bt82x img_cvt --input <input> --output-dir <output-dir> --format <format>
```

### Convert an image (typed tool — mandatory confirmation flow)

Step 1 — build the command and get a preview (`eab_img_cvt`):

```text
{
  "EAB_TOOL_PATH": "C:\\Program Files\\EAB\\tools\\eab_tools.exe",
  "input": "assets/logo.png",
  "output_dir": "./out",
  "format": "RGB565",
  "chip_gen": "bt82x"
}
```

This ALWAYS returns `status: "confirmation_required"` with a `requestId`, the full command preview, and a prompt asking the user whether the options are OK.

Step 2 — adjust options if needed (`update_eab_tool_call`). For example, switch the format and add an output name:

```text
{
  "requestId": "<requestId from step 1>",
  "options": { "format": "ARGB8", "output_name": "logo" }
}
```

Returns the updated preview (`--format ARGB8 --output-name logo`).

Step 3 — run only after the user confirms (`execute_eab_tool_call`):

```text
{
  "requestId": "<requestId from step 1>",
  "confirm": true
}
```

The CLI is never invoked unless this final step runs with `confirm: true`.

### Compress assets

`eab_compress` — a shared command, so it has no `chip_gen`:

```text
{
  "inputs": "image1.raw;image2.raw",
  "output_dir": "./out",
  "compress_lib": "zlib",
  "compress_level": 6,
  "validate": false,
  "decompress": false
}
```

### Convert binary data to a C array

`eab_bin2c`:

```text
{
  "input_file": "assets/logo.raw",
  "output_dir": "./generated",
  "notation": "hexa",
  "type": "byte",
  "endian": "little"
}
```

### Flash with explicit confirmation

High-risk tools such as `eab_flash_prog` are always gated: build a preview with `eab_flash_prog`, adjust options with `update_eab_tool_call` if needed, and run with `execute_eab_tool_call` after the user approves:

```text
{
  "chip_gen": "bt82x",
  "module": "FT4222",
  "update": "./out/flash.bin"
}
```

Then `execute_eab_tool_call` with `confirm: true` after the user approves the preview.

### Switch chip families

For commands that support both chip families, use `chip_gen`:

```text
{
  "chip_gen": "bt81x",
  "input": "./assets/splash.png",
  "output_dir": "./out",
  "format": "L4"
}
```

## Spec-driven server (`EAB_mcp_data*.json`)

Everything that defines this MCP server lives in one file at the repository root:

| Section | Contents |
|---|---|
| `server` | Server name, version, description |
| `skills` | Capability / skill names |
| `tools` | Generic + natural-language tool definitions (name, description, input schema, handler) |
| `typedTools` | How per-command typed tools are generated (prefix, chip/path params, confirmation note) |
| `messages` | All user-facing / status strings (with `{placeholders}`) |
| `outputs` | Status vocabulary and per-status response fields |
| `catalog.commands` | The command catalog embedded inline — the single source of truth |

The source code is a **generic engine** — it contains no tool names, descriptions or message strings. It reads the spec (including the embedded catalog) and publishes the tools automatically.

### Create a new MCP server with just a JSON file

1. Copy the spec file(s) — `EAB_mcp_data.json` (EAB <= 4.5) and/or `EAB_mcp_data_for_EAB4.6.0.json` (EAB 4.6+).
2. Change `server.name`, `messages`, `tools` (names/descriptions), and replace `catalog.commands` with your own command catalog.

## MCP Client configuration

The server runs as a local stdio MCP server.

### Universal config

```text
{
  "mcpServers": {
    "eab_tools": {
      "type": "stdio",
      "command": "node",
      "args": ["dist/index.js"],
      "cwd": "<ABSOLUTE_PATH_TO_REPO>/src",
    }
  }
}
```

If your client does not support `cwd`, replace `args` with an absolute path:

```text
"args": ["<ABSOLUTE_PATH_TO_REPO>/src/dist/index.js"]
```

### Supported clients (full list)

<details>
  <summary><strong>Amp</strong></summary>

Use Amp MCP settings and paste the universal config above.

Quick CLI option:

```bash
amp mcp add eab_tools -- node <ABSOLUTE_PATH_TO_REPO>/src/dist/index.js
```

</details>

<details>
  <summary><strong>Antigravity</strong></summary>

In Antigravity MCP server settings, add a custom local MCP server using the universal config.

</details>

<details>
  <summary><strong>Claude Code</strong></summary>

Add the server with Claude CLI:

```bash
claude mcp add eab_tools --scope user node <ABSOLUTE_PATH_TO_REPO>/src/dist/index.js
```

Set your executable path and tool-reference path in environment/client settings.

</details>

<details>
  <summary><strong>Cline</strong></summary>

In Cline MCP settings, use the universal config.

</details>

<details>
  <summary><strong>Codex</strong></summary>

Use Codex MCP settings with the universal config, or install via CLI:

```bash
codex mcp add eab_tools -- node <ABSOLUTE_PATH_TO_REPO>/src/dist/index.js
```

</details>

<details>
  <summary><strong>Command Code</strong></summary>

Add a local MCP server in Command Code using the universal config.

CLI option:

```bash
cmd mcp add eab_tools --scope user node <ABSOLUTE_PATH_TO_REPO>/src/dist/index.js
```

</details>

<details>
  <summary><strong>Copilot CLI</strong></summary>

In Copilot CLI, run `/mcp add` and configure:

- Server name: `eab_tools`
- Server type: Local
- Command: `node dist/index.js`
- CWD: `<ABSOLUTE_PATH_TO_REPO>/src`

</details>

<details>
  <summary><strong>Copilot / VS Code</strong></summary>

Use VS Code MCP server settings and apply the universal config and CTRL + Shift + P to apply changes.

By CLI (optional):

```bash
code --add-mcp "{\"name\":\"eab_tools\",\"command\":\"node\",\"args\":[\"dist/index.js\"],\"cwd\":\"PATH-TO/EAB-CLI-MCP-Server/src\",\"env\":{}}"
```

Or by JSON:

CTRL + Shift + X, search for "Ctrl+Shift+P → MCP: Open User Configuration", it will display a mcp.json file, paste this content to mcp.json:
```
{
	"servers": {
		"eab_tools": {
			"command": "node",
			"args": [
				"dist/index.js"
			],
			"cwd": "PATH-TO/EAB-CLI-MCP-Server/src"
		}
	},
	"inputs": []
}
```


</details>

<details>
  <summary><strong>Cursor</strong></summary>

In Cursor settings, add a new MCP server and paste the universal config.

</details>

<details>
  <summary><strong>Factory CLI</strong></summary>

Use Factory CLI MCP command:

```bash
droid mcp add eab_tools "node <ABSOLUTE_PATH_TO_REPO>/src/dist/index.js"
```

</details>

<details>
  <summary><strong>Gemini CLI</strong></summary>

Project scope:

```bash
gemini mcp add eab_tools node <ABSOLUTE_PATH_TO_REPO>/src/dist/index.js
```

User scope:

```bash
gemini mcp add -s user eab_tools node <ABSOLUTE_PATH_TO_REPO>/src/dist/index.js
```

</details>

<details>
  <summary><strong>Gemini Code Assist</strong></summary>

Use Gemini Code Assist MCP settings and paste the universal config.

</details>

<details>
  <summary><strong>JetBrains AI Assistant & Junie</strong></summary>

In JetBrains settings (`AI Assistant` or `Junie` MCP settings), add a local MCP server using the universal config.

</details>

<details>
  <summary><strong>Kiro</strong></summary>

Open Kiro MCP configuration and apply the universal config.

</details>

<details>
  <summary><strong>Katalon Studio</strong></summary>

Katalon StudioAssist can consume this server through an MCP proxy. Run your stdio server behind a streamable HTTP proxy if required, then connect StudioAssist to that endpoint.

</details>

<details>
  <summary><strong>Mistral Vibe</strong></summary>

Example `~/.vibe/config.toml`:

```toml
[[mcp_servers]]
name = "eab_tools"
transport = "stdio"
command = "node"
args = ["dist/index.js"]
cwd = "<ABSOLUTE_PATH_TO_REPO>/src"
```

</details>

<details>
  <summary><strong>OpenCode</strong></summary>

Example OpenCode config:

```text
{
  "mcp": {
    "eab_tools": {
      "type": "local",
      "command": "node",
      "args": ["dist/index.js"],
      "cwd": "<ABSOLUTE_PATH_TO_REPO>/src",
    }
  }
}
```

</details>

<details>
  <summary><strong>Qoder</strong></summary>

In Qoder settings, add an MCP server and use the universal config.

</details>

<details>
  <summary><strong>Qoder CLI</strong></summary>

Project scope:

```bash
qodercli mcp add eab_tools -- node <ABSOLUTE_PATH_TO_REPO>/src/dist/index.js
```

User scope:

```bash
qodercli mcp add -s user eab_tools -- node <ABSOLUTE_PATH_TO_REPO>/src/dist/index.js
```

</details>

<details>
  <summary><strong>Visual Studio</strong></summary>

In Visual Studio MCP settings, add a local MCP server using the same command.

</details>

<details>
  <summary><strong>Warp</strong></summary>

In Warp settings (`AI` → `Manage MCP Servers`), add `eab_tools` with the universal config.

</details>

<details>
  <summary><strong>Windsurf</strong></summary>

In Windsurf MCP configuration, use the universal config.

</details>

### Generic MCP config variants

Some clients use a top-level `servers` key instead of `mcpServers`. Reuse the same `node` command, args.

## Testing

A self-contained E2E test suite (`scripts/run-e2e-tests.mjs`) spawns the built server, performs the MCP handshake, and asserts the tool registry, natural-language ranking, typed-tool schemas, and the two-step execution flow. It writes the results to `test.md`.

```bash
npm --prefix src run build
node scripts/run-e2e-tests.mjs
```

See `test.md` for the latest recorded results.

## Contributing

Contributions are welcome. A good pull request usually includes one or more of the following:

- improved tool definitions in the reference files
- better parsing, validation, or execution behavior in `src/script/`

Before contributing, please read `CONTRIBUTING.md`.

## License

This repository does not currently include a `LICENSE` file.

If you plan to publish or redistribute the project, add an explicit license file first so consumers know the terms of use.
