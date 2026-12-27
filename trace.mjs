// Offline, Node >=20.  Build refreshes artifacts. Check never writes to the checkout.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5, migrateV4ToV5, mountKnowledgeImageV5 } from '@knolo/core';

const root = dirname(fileURLToPath(import.meta.url));
const build = process.argv[2] === 'build';
const terms = ['witnessalpha', 'witnessbeta', 'witnessgamma', 'readingdelta'];
const json = x => JSON.stringify(x, null, 2) + '\n';
const read = file => readFileSync(file, 'utf8');
const bin = (name, file) => join(root, 'node_modules', '@knolo', name, 'bin', file + '.mjs');
const policy = { version: 1, default: 'deny', rules: ['read', 'query'].map(action =>
  ({ effect: 'allow', action, kind: 'chunk', principal: 'reader' })) };

async function queryAll(cwd, config, pin, docs) {
  const proc = spawn(process.execPath, [bin('mcp', 'knolo-mcp'), '--config', config],
    { cwd, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const closed = once(proc, 'close');
  const timeout = setTimeout(() => proc.kill(), 30000);
  proc.stdin.on('error', () => proc.kill());
  const responses = createInterface({ input: proc.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  let id = 0;
  const send = msg => proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
  async function rpc(method, params) {
    send({ id: ++id, method, params });
    while (true) {
      const line = await responses.next();
      assert(!line.done, 'MCP connection closed before ' + method);
      const msg = JSON.parse(line.value);
      if (msg.id === undefined) continue;
      assert.equal(msg.id, id, 'Unexpected MCP response');
      assert(!msg.error && !msg.result?.isError, 'MCP request failed: ' + method);
      return msg.result;
    }
  }
  async function call(name, args) {
    const response = await rpc('tools/call', { name, arguments: args });
    return response.structuredContent ?? JSON.parse(response.content[0].text);
  }
  try {
    const hello = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {},
      clientInfo: { name: 'edition-demo', version: '1.0' } });
    assert.equal(hello.serverInfo.version, '0.2.4');
    send({ method: 'notifications/initialized' });
    for (const doc of docs) {
      const { hits, receipts } = await call('knolo_search', { query: doc.term });
      assert.equal(hits.length, 1, doc.term + ': expected one result');
      assert.equal(receipts.length, 1);
      const hit = hits[0];
      assert.equal(hit.stateRoot, pin.stateRoot);
      assert.equal(hit.objectId, doc.objectId, doc.term + ': wrong source');
      assert.equal(hit.receiptId, receipts[0].receiptId);
      assert.equal(hit.excerpt, doc.text, doc.term + ': search content mismatch');
      const got = await call('knolo_get', { imageId: 'edition', objectId: doc.objectId, stateRoot: pin.stateRoot });
      assert.equal(got.objectId, doc.objectId);
      assert.equal(got.content, doc.text, doc.term + ': get content mismatch');
      doc.hit = hit;
    }
  } finally {
    proc.stdin.end();
    if (proc.exitCode === null) proc.kill();
    clearTimeout(timeout);
    await closed;
  }
}

async function run(cwd) {
  for (const [module, expected] of [['cli', '6.2.11'], ['core', '6.2.4'], ['mcp', '0.2.4']]) {
    const pkg = JSON.parse(read(join(root, 'node_modules', '@knolo', module, 'package.json')));
    assert.equal(pkg.version, expected, 'Run npm ci --ignore-scripts to restore pinned dependencies');
  }
  const cli = (...args) => execFileSync(process.execPath, [bin('cli', 'knolo'), ...args],
    { cwd, encoding: 'utf8', windowsHide: true, timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] });
  const tmp = name => join(cwd, name);
  const out = join(root, 'artifacts');
  const outputs = new Map();
  function stage(name, data) {
    const bytes = Buffer.from(data);
    if (!build) assert(bytes.equals(readFileSync(join(out, name))), name + ': differs from rebuilt output');
    writeFileSync(tmp(name), bytes);
    outputs.set(name, bytes);
  }

  // Supply only explicitly matched, regular Markdown inputs to the CLI.
  const source = join(root, 'sources');
  const files = readdirSync(source, { withFileTypes: true })
    .filter(x => x.isFile() && x.name.endsWith('.md')).map(x => ({
      name: x.name, text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(join(source, x.name)))
    }));
  assert.equal(files.length, terms.length, 'Unexpected source count');
  const docs = terms.map(term => {
    const matches = files.filter(f => new RegExp('\\b' + term + '\\b', 'i').test(f.text));
    assert.equal(matches.length, 1, term + ': expected exactly one matching Markdown file');
    const { name, text } = matches[0];
    assert.equal(name, term + '.md', 'Source name differs from lookup');
    assert(Buffer.byteLength(text) <= 65536, name + ': exceeds the MCP excerpt limit');
    return { term, file: 'sources/' + name, text };
  });
  assert.equal(new Set(docs.map(x => x.file)).size, terms.length, 'Use distinct source files');
  mkdirSync(tmp('sources'));
  for (const doc of docs) writeFileSync(tmp(doc.file), doc.text);
  writeFileSync(tmp('knolo.config.json'), json({ version: 1, sources: [{ name: 'edition', path: 'sources' }],
    output: { path: 'edition.v4' } }));
  cli('build');

  // CLI 6.2.11 builds V4. Migrate its objects and bind a read-only V5 policy for MCP.
  const migrated = await migrateV4ToV5(Uint8Array.from(readFileSync(tmp('edition.v4'))));
  const { objects } = mountKnowledgeImageV5(migrated.image);
  const image = createKnowledgeImageV5({ objects, actor: 'edition', policy });
  stage('pack.v5', image.bytes);
  const pin = { sha256: createHash('sha256').update(image.bytes).digest('hex'), stateRoot: image.stateRoot };
  stage('pin.json', json(pin));
  stage('policy.json', json(policy));
  for (const doc of docs) {
    const chunks = image.objects.filter(o => o.kind === 'chunk' && o.meta.docId === doc.file);
    assert.equal(chunks.length, 1, doc.file + ': missing or duplicate chunk');
    assert(Buffer.from(chunks[0].bytes).equals(Buffer.from(doc.text)), doc.file + ': wrong chunk content');
    doc.objectId = chunks[0].id;
  }
  const config = tmp('mcp.json');
  writeFileSync(config, json({ agentId: 'mcp', sessionId: 'edition-demo', auditDir: tmp('audit'),
    maxExcerptBytes: 65536, mounts: [{ id: 'edition', path: tmp('pack.v5'), ...pin,
      policyPath: tmp('policy.json'), principal: 'reader', agents: ['mcp'] }] }));
  await queryAll(cwd, config, pin, docs);
  for (const { term, file, objectId, text, hit } of docs) {
    const name = term + '.receipt.json';
    // Clock and receipt ID vary per search. Replay the published bundle in check mode.
    const raw = build ? cli('receipt', 'export', hit.receiptId, '--config', config, '--redact')
                      : read(join(out, name));
    const bundle = JSON.parse(raw);
    assert.equal(raw, json(bundle), name + ': expected original JSON formatting');
    assert.deepEqual(bundle.redacted, { caller: true });
    assert.deepEqual(bundle.policy, policy);
    assert.equal(bundle.principal, 'reader');
    const r = bundle.receipt;
    assert(!('caller' in r), name + ': caller must be redacted');
    assert.equal(r.query, term);
    assert.equal(r.match, 'all');
    assert.equal(r.byteSha256, pin.sha256);
    assert.equal(r.stateRoot, pin.stateRoot);
    assert.equal(r.imageId, 'edition');
    assert.equal(r.queryResult.planRoot, hit.planRoot);
    assert.equal(r.queryResult.resultRoot, hit.resultRoot);
    assert.equal(r.hitCount, 1);
    assert.deepEqual(r.returned, [{ objectId, start: 0, end: Buffer.byteLength(text) }]);
    stage(name, raw);
    for (const action of ['verify', 'cite']) {
      const report = cli('receipt', action, name, '--pack', 'pack.v5');
      const value = JSON.parse(report);
      if (action === 'verify') {
        assert(value.ok && value.redactedCaller && value.decision === 'allow');
        assert.equal(value.receiptId, r.receiptId);
      }
      stage(term + '.' + action + '.json', report);
    }
    console.log(term + ' -> ' + file + ' [' + r.receiptId + '] OK');
  }
  if (build) {
    mkdirSync(out, { recursive: true });
    for (const [name, data] of outputs) writeFileSync(join(out, name), data);
  }
  console.log(json(pin).trim());
}
if (process.argv.length !== 3 || (!build && process.argv[2] !== 'check')) {
  console.error('Usage: node trace.mjs build | check');
  process.exitCode = 2;
} else {
  const cwd = mkdtempSync(join(tmpdir(), 'knolo-edition-'));
  try { await run(cwd); }
  catch (e) { console.error('Trace failed:', e.stderr?.trim() || e.message); process.exitCode = 1; }
  finally { rmSync(cwd, { force: true, recursive: true }); }
}
