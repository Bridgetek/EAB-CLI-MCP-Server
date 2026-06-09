# Bridgetek Eve Asset Builder MCP Server

Bridgetek Eve Asset Builder MCP Server is a Model Context Protocol (MCP) server for Bridgetek Eve Asset Builder / EAB Tools. It exposes EAB CLI capabilities to MCP-compatible assistants through a local Node.js process.

## What is Bridgetek Eve Asset Builder MCP Server?

It is a bridge between MCP clients and Bridgetek Eve Asset Builder command-line tooling.

Instead of implementing one MCP tool manually for every CLI command, the server loads tool definitions from the project reference and publishes them automatically.

This helps with:

- discovering available EAB commands from AI assistants
- running conversion/compression workflows
- generating firmware-friendly artifacts
- supporting both `bt82x` and legacy chip workflows from one MCP server

## Bridgetek Eve Asset Builder MCP Server

## Core Features

- Automatic MCP tool descriptors generated from the tool schema
- Support for both BT82X and legacy command families
- Input binding from structured arguments to CLI flags/positionals
- Server-level runtime controls such as `chip` (`82x` / `pre82x`), `$dry_run`, `$debug`, `$timeout_ms`, and `confirmed`
- Safety gating for high-danger tools
- Live tool reload support
- Structured logging and command history support

## Quick Start

### 1) Get source code and install prerequisites

- Clone source from GitHub:

```bash
git clone github.com/BridgetekChip/EAB_MCP_Server.git
cd EAB_MCP_Server
```

- Install Bridgetek EAB from the official page: https://brtchip.com/eab/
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

- the EAB executable (`eab_tools.exe`)
- the Node JS script under `dist/index.js`

You can set these values in your MCP client environment/settings.

### 4) Add the server to your MCP client

Use the snippets in [MCP Client configuration](#mcp-client-configuration).

### 5) Try a quick prompt

- `List EAB available tools`
- `Show inputs for bt82x compression tool`
- `Run bt82x bin2c with a sample file`

## Available Tools

Please check tools list defined in docs/eab_tools_cli_reference.xlsm

## Usage Examples

### Compress assets for BT82X

Use bt82x to compress one or more asset files.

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

### Convert binary data to C array

Use bt82x to generate `.c`/`.h` code of a binary file.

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

High-risk tools like `bt82x_flash_prog` or `legacy_flash_prog` may require explicit confirmation.

```text
{
  "input_file": "./out/firmware.img",
  "confirmed": true,
  "chip": "82x"
}
```

### Switch chip families

For tools supporting both chip families:

```text
{
  "chip": "pre82x",
  "input_file": "./assets/splash.raw"
}
```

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

## Contributing

Contributions are welcome. A good pull request usually includes one or more of the following:

- improved tool definitions in the reference files
- better parsing, validation, or execution behavior in `src/script/`

Before contributing, please read `CONTRIBUTING.md`.

## License

This repository does not currently include a `LICENSE` file.

If you plan to publish or redistribute the project, add an explicit license file first so consumers know the terms of use.
