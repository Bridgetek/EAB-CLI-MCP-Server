/**
 * Bundle the EAB MCP server into the VS Code extension under `server/`.
 *
 * Steps:
 *  1. esbuild-bundle the MCP server entry (src/script/index.ts) into a single
 *     self-contained `server/dist/index.js` — this pulls in
 *     `@modelcontextprotocol/sdk` so the .vsix has no external npm dependency.
 *  2. Copy the spec file (EAB_mcp_data.json) into `server/`.
 *
 * The extension's contributes.mcp + extension.ts point at:
 *    server/dist/index.js   (MCP server)
 *    server/EAB_mcp_data.json  (spec)
 */

import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const extRoot = resolve(__dirname, '..');
const repoRoot = resolve(extRoot, '..', '..');

// Source server location: the built TS output lives in src/dist (flattened).
const srcScriptDir = resolve(repoRoot, 'src', 'script');
const srcEntry = resolve(srcScriptDir, 'index.ts');
// Fallback: if the .ts source is unavailable, bundle the prebuilt dist/index.js.
const srcDistEntry = resolve(repoRoot, 'src', 'dist', 'index.js');

const outDir = join(extRoot, 'server', 'dist');
const outFile = join(outDir, 'index.js');
const specFile = join(extRoot, 'server', 'EAB_mcp_data.json');

const specSource = resolve(repoRoot, 'EAB_mcp_data.json');

async function main() {
  mkdirSync(outDir, { recursive: true });

  // Pick the entry point: prefer TypeScript source, else the prebuilt dist.
  const entry = existsSync(srcEntry) ? srcEntry : srcDistEntry;
  console.log(`[bundle] Bundling MCP server from: ${entry}`);

  await build({
    entryPoints: [entry],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node18',
    sourcemap: false,
    external: [], // bundle everything, including @modelcontextprotocol/sdk
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
    logLevel: 'info',
  });

  // Copy the spec file.
  if (existsSync(specSource)) {
    cpSync(specSource, specFile);
    console.log(`[bundle] Copied spec: ${specFile}`);
  } else {
    throw new Error(`Missing spec source: ${specSource}`);
  }

  console.log('[bundle] Done.');
}

main().catch((err) => {
  console.error('[bundle] Failed:', err);
  process.exit(1);
});
