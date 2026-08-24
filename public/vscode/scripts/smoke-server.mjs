/**
 * Smoke test for the bundled EAB MCP server.
 * Spawns server/dist/index.js over stdio, sends initialize + tools/list,
 * and prints the number of tools returned.
 *
 * Usage: node scripts/smoke-server.mjs [path-to-spec]
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const path = require('node:path');

const root = path.resolve(import.meta.dirname, '..');
const specPath = process.argv[2] || path.join(root, 'server', 'EAB_mcp_data.json');
const serverPath = path.join(root, 'server', 'dist', 'index.js');

const child = spawn('node', [serverPath], {
  env: { ...process.env, EAB_MCP_SPEC: specPath },
  stdio: ['pipe', 'pipe', 'pipe'],
});

let stderr = '';
child.stderr.on('data', (d) => (stderr += d.toString()));

function send(obj) {
  child.stdin.write(JSON.stringify(obj) + '\n');
}

const results = {};

const done = new Promise((resolve) => {
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d.toString();
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.id === 1) results.initialize = msg;
      if (msg.id === 2) results.tools = msg;
      if (results.initialize && (results.tools || msg.id === 2)) resolve();
    }
  });
});

send({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'smoke-test', version: '0.0.6' },
  },
});

setTimeout(() => {
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
}, 400);

setTimeout(() => child.kill(), 4000);

done.then(() => {
  const init = results.initialize?.result;
  const tools = results.tools?.result?.tools;
  console.log('Server name   :', init?.serverInfo?.name);
  console.log('Server version:', init?.serverInfo?.version);
  console.log('Tools count   :', tools ? tools.length : 'N/A');
  console.log('First tools   :', tools ? tools.slice(0, 6).map((t) => t.name).join(', ') : 'N/A');
  console.log('STDERR        :', stderr.trim() || '(none)');
  process.exit(tools && tools.length > 0 ? 0 : 1);
}).catch((e) => {
  console.error('Smoke test failed:', e, stderr);
  process.exit(1);
});
