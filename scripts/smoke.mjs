#!/usr/bin/env node
/**
 * Smoke test for the built helcim-mcp server.
 *
 * Verifies that the built MCP server:
 *   1. Starts and responds to the MCP initialize handshake.
 *   2. Exposes exactly the 13 read-only tools.
 *   3. Exposes NO write or money-moving tools.
 *
 * Exits non-zero on any failure. Used by CI and the release checklist.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const serverPath = join(__dirname, '..', 'packages', 'mcp', 'dist', 'index.js');

const READ_ONLY_TOOLS = [
  'connection_test',
  'list_customers',
  'get_customer',
  'list_invoices',
  'get_invoice',
  'list_card_transactions',
  'get_card_transaction',
  'list_card_batches',
  'get_card_batch',
  'list_payment_plans',
  'get_payment_plan',
  'list_subscriptions',
  'get_subscription',
];

const WRITE_KEYWORDS = [
  'create', 'update', 'delete', 'refund', 'capture', 'reverse',
  'withdraw', 'settle', 'purchase', 'void', 'charge', 'tokenize',
];

function fail(msg) {
  console.error(`[smoke] FAIL: ${msg}`);
  process.exit(1);
}

async function main() {
  const child = spawn('node', [serverPath], {
    env: { ...process.env, HELCIM_API_TOKEN: 'smoke_test_token_1234567890abcdef' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => (stdout += d.toString()));
  child.stderr.on('data', (d) => (stderr += d.toString()));

  const send = (obj) => child.stdin.write(JSON.stringify(obj) + '\n');

  // MCP handshake
  send({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'smoke', version: '0.0.1' },
    },
  });
  await sleep(300);
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  await sleep(300);
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });

  // Wait for the tools/list response (id:2). The initialize response also
  // contains the string "tools" in its capabilities, so match on the tools
  // array that starts the tools/list result instead.
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (stdout.includes('"tools":[{')) break;
    await sleep(100);
  }

  child.kill();

  if (!stdout.includes('"tools"')) {
    fail(`server did not respond to tools/list. stderr: ${stderr.slice(0, 500)}`);
  }

  // Parse the tools/list response. The MCP server writes each JSON message
  // on its own line, so split on newlines and parse each complete line.
  let tools = null;
  for (const line of stdout.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.result && Array.isArray(parsed.result.tools)) {
        tools = parsed.result.tools;
        break;
      }
    } catch {
      // not a complete JSON line yet
    }
  }

  if (!tools) {
    fail('could not parse tools/list response');
  }

  const names = tools.map((t) => t.name).sort();
  const expected = [...READ_ONLY_TOOLS].sort();

  if (names.length !== expected.length) {
    fail(`expected ${expected.length} tools, got ${names.length}: ${names.join(', ')}`);
  }
  for (let i = 0; i < expected.length; i++) {
    if (names[i] !== expected[i]) {
      fail(`tool mismatch: expected "${expected[i]}", got "${names[i]}"`);
    }
  }

  // Assert no write tools.
  for (const name of names) {
    for (const kw of WRITE_KEYWORDS) {
      if (name.includes(kw)) {
        fail(`write tool found: "${name}" contains "${kw}"`);
      }
    }
  }

  console.log(`[smoke] PASS: server exposes exactly ${names.length} read-only tools, no write tools.`);
  console.log(`[smoke] Tools: ${names.join(', ')}`);
  process.exit(0);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((err) => {
  console.error('[smoke] unexpected error:', err);
  process.exit(1);
});
