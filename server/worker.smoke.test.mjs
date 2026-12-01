// Smoke test: all 5 tools through the Worker handler, valid and invalid input, compared with the
// responses captured from main at 0.5.6 (zod 3) in fixtures/main-0.5.6-tools-and-calls.json.
// Tool schemas and valid-call results must match exactly; invalid-call errors must keep the same shape,
// code, tool and failing argument (zod 4 only rewords the human-readable validation message).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import worker from './worker.ts';

const baseline = JSON.parse(readFileSync(new URL('./fixtures/main-0.5.6-tools-and-calls.json', import.meta.url), 'utf8'));
const H = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
let id = 0;
async function rpc(method, params) {
  const res = await worker.fetch(new Request('https://mcp.test/mcp', { method: 'POST', headers: H, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }), { BUILD_VERSION: 'x' });
  const t = await res.text();
  const m = t.match(/^data: (.*)$/m);
  const body = JSON.parse(m ? m[1] : t);
  delete body.id;
  return { status: res.status, body };
}
const canon = (o) => Array.isArray(o) ? o.map(canon) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, canon(o[k])])) : o;
const J = (o) => JSON.stringify(canon(o));
// Known, accepted zod 4 differences in the JSON Schema: .int() adds a safe-integer bound to the unbounded
// offset, and the passthrough output object is `{}` instead of `true` (both mean "anything").
const normalize = (tools) => canon(tools).map((t) => {
  const c = JSON.parse(JSON.stringify(t));
  if (c.name === 'find_verses_by_root') delete c.inputSchema.properties.offset.maximum;
  if (c.outputSchema?.additionalProperties !== undefined) c.outputSchema.additionalProperties = true;
  return c;
});
const split = (text) => {
  const m = text.match(/^(MCP error -32602: Input validation error: Invalid arguments for tool \S+): .* at (\S+)$/s);
  return m ? [m[1], m[2]] : [text];
};

test('tools/list schemas match main (zod 3) apart from the accepted zod 4 differences', async () => {
  const { body } = await rpc('tools/list', {});
  const tools = body.result.tools.sort((a, b) => a.name.localeCompare(b.name));
  assert.equal(tools.length, 5);
  assert.deepEqual(normalize(tools), normalize(baseline.tools));
  for (const t of tools) assert.equal(t.inputSchema.additionalProperties, false, `${t.name} keeps additionalProperties:false`);
});

test('all 5 tools: valid and invalid calls match main', async () => {
  const seen = new Set();
  for (const c of baseline.calls) {
    const { status, body } = await rpc('tools/call', { name: c.tool, arguments: c.args });
    seen.add(c.tool);
    assert.equal(status, c.status, `${c.tool} ${c.label} status`);
    const was = c.body.result?.isError;
    if (!was) { assert.deepEqual(canon(body), canon(c.body), `${c.tool} ${c.label}`); continue; }
    assert.equal(body.result.isError, true, `${c.tool} ${c.label} isError`);
    assert.deepEqual(Object.keys(body.result).sort(), Object.keys(c.body.result).sort());
    assert.equal(body.result.content.length, 1);
    assert.equal(body.result.content[0].type, 'text');
    assert.deepEqual(split(body.result.content[0].text), split(c.body.result.content[0].text), `${c.tool} ${c.label} error`);
  }
  assert.deepEqual([...seen].sort(), ['check_root_answer', 'find_verses_by_root', 'get_root_drill', 'get_verse_morphology', 'lookup_root_or_word', 'nope']);
});

test('unknown extra arguments are still ignored, not rejected', async () => {
  const { body } = await rpc('tools/call', { name: 'get_verse_morphology', arguments: { surah: 1, ayah: 1, extra: 'x' } });
  assert.ok(!body.result.isError);
});
