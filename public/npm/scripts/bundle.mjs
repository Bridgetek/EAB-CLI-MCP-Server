/**
 * Bundle the EAB MCP server into the npm package (public/npm).
 *
 * Steps:
 *  1. esbuild-bundle the MCP server entry (src/script/index.ts, or the prebuilt
 *     src/dist/index.js as a fallback) into a single self-contained
 *     `dist/index.js` — this pulls in `@modelcontextprotocol/sdk`, so the
 *     published package has NO runtime dependencies.
 *  2. Copy the spec file (EAB_mcp_data.json) into the package root, next to
 *     dist/. The server locates it by walking up from the bundle directory.
 *
 * The package's bin (`@bridgetek/eab-mcp-server`) points at dist/index.js, and the esbuild
 * banner prepends a `#!/usr/bin/env node` shebang so `npx @bridgetek/eab-mcp-server` works
 * on any OS.
 */

import { build } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');
const repoRoot = resolve(pkgRoot, '..', '..');

// Source server location: the built TS output lives in src/dist (flattened).
const srcEntry = resolve(repoRoot, 'src', 'script', 'index.ts');
// Fallback: if the .ts source is unavailable, bundle the prebuilt dist/index.js.
const srcDistEntry = resolve(repoRoot, 'src', 'dist', 'index.js');

const outDir = join(pkgRoot, 'dist');
const outFile = join(outDir, 'index.js');
const specSource = resolve(repoRoot, 'EAB_mcp_data.json');
const specOut = join(pkgRoot, 'EAB_mcp_data.json');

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
    // Shebang makes the bin runnable via npx; createRequire shim keeps the
    // bundled ESM code able to require CJS modules (node:module is built-in).
    banner: {
      js: "#!/usr/bin/env node\nimport { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
    },
    logLevel: 'info',
  });

  // Copy the spec file.
  if (existsSync(specSource)) {
    cpSync(specSource, specOut);
    console.log(`[bundle] Copied spec: ${specOut}`);
  } else {
    throw new Error(`Missing spec source: ${specSource}`);
  }

  // Keep the packaged spec's server.version in sync with the npm package version.
  try {
    const pkg = JSON.parse(readFileSync(join(pkgRoot, 'package.json'), 'utf8'));
    const spec = JSON.parse(readFileSync(specOut, 'utf8'));
    if (pkg.version && spec.server && spec.server.version !== pkg.version) {
      spec.server.version = pkg.version;
      writeFileSync(specOut, JSON.stringify(spec, null, 2) + '\n', 'utf8');
      console.log(`[bundle] Spec server.version -> ${pkg.version}`);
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
