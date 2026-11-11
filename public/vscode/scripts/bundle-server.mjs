/**
 * Bundle the EAB MCP server into the VS Code extension under `server/`.
 *
 * Steps:
 *  1. esbuild-bundle the MCP server entry (src/script/index.ts) into a single
 *     self-contained `server/dist/index.js` — this pulls in
 *     `@modelcontextprotocol/sdk` so the .vsix has no external npm dependency.
 *  2. Copy the spec files (EAB_mcp_data*.json) into `server/`.
 *
 * The extension's contributes.mcp + extension.ts point at:
 *    server/dist/index.js   (MCP server)
 *    server/EAB_mcp_data*.json  (specs — one per supported EAB version)
 */

import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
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

/** Every spec file in the repo root — one per supported EAB version. */
function specSources() {
  return readdirSync(repoRoot)
    .filter((name) => /^EAB_mcp_data.*\.json$/i.test(name))
    .map((name) => ({ source: resolve(repoRoot, name), out: join(extRoot, 'server', name) }));
}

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

  // Copy every spec file (one per supported EAB version).
  const specs = specSources();
  if (specs.length === 0) {
    throw new Error(`Missing spec source in ${repoRoot}`);
  }
  for (const { source, out } of specs) {
    cpSync(source, out);
    console.log(`[bundle] Copied spec: ${out}`);
  }

  // Keep each packaged spec's server.version in sync with the extension version.
  try {
    const pkg = JSON.parse(readFileSync(join(extRoot, 'package.json'), 'utf8'));
    for (const { out } of specs) {
      const spec = JSON.parse(readFileSync(out, 'utf8'));
      if (pkg.version && spec.server && spec.server.version !== pkg.version) {
        spec.server.version = pkg.version;
        writeFileSync(out, JSON.stringify(spec, null, 2) + '\n', 'utf8');
        console.log(`[bundle] ${out} server.version -> ${pkg.version}`);
      }
    }
  } catch (err) {
    console.warn(`[bundle] Could not patch spec version: ${err instanceof Error ? err.message : String(err)}`);
  }

  console.log('[bundle] Done.');
}

main().catch((err) => {
  console.error('[bundle] Failed:', err);
  process.exit(1);
});
