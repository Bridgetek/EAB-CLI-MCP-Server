# Contributing to Bridgetek EAB MCP Server

Thanks for your interest in contributing.

This repository hosts the **Bridgetek Eve Asset Builder MCP Server** and related documentation for exposing EAB CLI tools to MCP clients.

- Company: **Bridgetek Pte Ltd**
- Official website: <https://brtchip.com>
- EAB product page: <https://brtchip.com/eab/>

## Project scope

Typical contribution areas:

- MCP server runtime and adapters in `src/`
- Tool definition/reference in CSV generated_eab_tools_cli_reference.csv file
- Client configuration examples in `README.md`
- Documentation under `docs/`

## Development setup

### Prerequisites

- Node.js 18+
- npm
- Bridgetek EAB Tools installed locally (for runtime/manual verification)

### Build the server

From repository root:

```sh
cd src
npm install
npm run build
```

Output entrypoint should be available at:

- `src/dist/index.js`

### Run locally

```sh
cd src
node dist/index.js
```

Or run with MCP Inspector:

```sh
cd src
npx @modelcontextprotocol/inspector node dist/index.js
```

## Contribution workflow

1. Fork this repo
2. Update docs/config examples together with code changes.
3. Open a Pull Request with clear context:
   - what changed
   - why it changed
   - how it was validated

All contributions require maintainer review before merge.

## Validation checklist (before opening PR)

At minimum, please verify:

- `npm run build` succeeds in `src/`
- server starts successfully from `dist/index.js`
- changed tool/config behavior works with at least one MCP client or MCP Inspector
- `README.md` / `docs/` are updated if applicable

## Updating tool definitions and reference files

When you modify tool definitions, keep reference files synchronized.

Key files:

- `src/generated_eab_tools_cli_reference.csv`
- `docs/eab_tools_cli_reference.xlsm`

## Documentation contributions

Documentation improvements are welcome.

- Main user docs: `README.md`
- docs: `docs/`

To build Sphinx docs:

```sh
cd docs
sphinx-build -b html ./ build/html
```

## Code of conduct

Be respectful and constructive in discussions and reviews.

By participating in this project, you agree to collaborate professionally and help maintain a welcoming environment for contributors and users.
