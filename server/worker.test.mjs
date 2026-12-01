import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import worker from './worker.ts';

const BASE = 'https://mcp.test';
const env = { BUILD_VERSION: '9.9.9', ALLOWED_ORIGINS: 'https://chatgpt.com,https://chat.openai.com' };
const hit = (path, init, e = env) => worker.fetch(new Request(BASE + path, init), e);

async function connect(t) {
  const client = new Client({ name: 'worker-test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
    fetch: (input, init) => worker.fetch(new Request(input, init), env),
  });
  t.after(() => client.close());
  await client.connect(transport);
  const call = (name, args) => client.callTool({ name, arguments: args });
  call.listTools = () => client.listTools();
  return call;
}

test('GET and HEAD / redirect 302 to the plugin page; unknown paths still 404', async () => {
  for (const method of ['GET', 'HEAD']) {
    const res = await hit('/', { method, redirect: 'manual' });
    assert.equal(res.status, 302, method);
    assert.equal(res.headers.get('Location'), 'https://qariai.app/arabic-roots/plugin');
  }
  const nope = await hit('/nope');
  assert.equal(nope.status, 404);
  assert.deepEqual(await nope.json(), { error: 'not_found' });
});

test('GET /health returns status and version; unknown routes 404', async () => {
  const res = await hit('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok', version: '9.9.9' });
  assert.equal((await hit('/nope')).status, 404);
  assert.equal((await hit('/.well-known/openai-apps-challenge')).status, 404);
  const challenge = await hit('/.well-known/openai-apps-challenge', {}, { ...env, OPENAI_APPS_CHALLENGE: 'tok123' });
  assert.equal(await challenge.text(), 'tok123');
});

test('tools/list exposes five tools with read-only annotations', async (t) => {
  const client = new Client({ name: 'worker-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
    fetch: (i, init) => worker.fetch(new Request(i, init), env),
  }));
  t.after(() => client.close());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((x) => x.name).sort(), ['check_root_answer', 'find_verses_by_root', 'get_root_drill', 'get_verse_morphology', 'lookup_root_or_word']);
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
    assert.equal(tool.annotations.openWorldHint, false);
    assert.equal(typeof tool.annotations.title, 'string', `${tool.name} lacks annotations.title`);
    assert.ok(tool.annotations.title.length > 0, `${tool.name} has empty annotations.title`);
  }
  assert.deepEqual(Object.fromEntries(tools.map((x) => [x.name, x.annotations.title])), {
    lookup_root_or_word: 'Look up a root or word',
    get_root_drill: 'Start an Arabic root drill',
    check_root_answer: 'Check a root drill answer',
    get_verse_morphology: 'Get verse morphology',
    find_verses_by_root: 'Find verses by root',
  });
});

test('input schemas: every property typed, no $ref, choice inlined', async (t) => {
  const client = new Client({ name: 'worker-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
    fetch: (i, init) => worker.fetch(new Request(i, init), env),
  }));
  t.after(() => client.close());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((x) => x.name).sort(),
    ['check_root_answer', 'find_verses_by_root', 'get_root_drill', 'get_verse_morphology', 'lookup_root_or_word']);
  for (const tool of tools) {
    assert.ok(tool.annotations?.title, `${tool.name} lacks annotations.title`);
    assert.ok(!JSON.stringify(tool).includes('$ref'), `${tool.name} contains $ref`);
    assert.ok(!JSON.stringify(tool.inputSchema).includes('$ref'), `${tool.name} inputSchema contains $ref`);
    for (const [prop, schema] of Object.entries(tool.inputSchema.properties ?? {})) {
      assert.ok(schema.type, `${tool.name}.${prop} lacks type`);
    }
  }
  // Every argument is documented: description with an example, and defaults/limits where they apply.
  const props = (name) => tools.find((x) => x.name === name).inputSchema.properties;
  for (const tool of tools) {
    for (const [prop, schema] of Object.entries(tool.inputSchema.properties ?? {})) {
      assert.ok(schema.description?.length > 20, `${tool.name}.${prop} lacks description`);
      assert.match(schema.description, /Examples?: /, `${tool.name}.${prop} lacks example`);
    }
  }
  assert.deepEqual(Object.keys(props('lookup_root_or_word')), ['query', 'verse']);
  assert.match(props('find_verses_by_root').limit.description, /Defaults to 50/);
  assert.match(props('find_verses_by_root').limit.description, /1 to 100/);
  assert.match(props('find_verses_by_root').offset.description, /Defaults to 0/);
  assert.match(props('find_verses_by_root').offset.description, /next_offset/);
  assert.match(props('get_verse_morphology').ayah.description, /286/);
  assert.match(props('lookup_root_or_word').verse.description, /21:33/);
  const check = tools.find((x) => x.name === 'check_root_answer');
  const { type, minimum, maximum } = check.inputSchema.properties.choice;
  assert.deepEqual({ type, minimum, maximum }, { type: 'integer', minimum: 1, maximum: 3 });
});

test('21:33 lookup returns the verified token', async (t) => {
  const call = await connect(t);
  const { structuredContent: r } = await call('lookup_root_or_word', { query: 'يسبحون', verse: '21:33' });
  assert.equal(r.status, 'verse_token');
  assert.equal(r.token.root, 'سبح');
  assert.equal(r.token.verse, '21:33');
});

test('pending verse 1:5 is withheld with the word-only offer', async (t) => {
  const call = await connect(t);
  const { structuredContent: r } = await call('lookup_root_or_word', { query: 'نَعْبُدُ', verse: '1:5' });
  assert.equal(r.status, 'verse_not_covered');
  assert.equal(Object.hasOwn(r, 'token'), false);
  assert.match(r.message, /vocabulary catalog without the verse reference/);
});

test('conflicting vowel mark returns vocalization_mismatch', async (t) => {
  const call = await connect(t);
  const { structuredContent: r } = await call('lookup_root_or_word', { query: 'يُسْبَحُونَ', verse: '21:33' });
  assert.equal(r.status, 'vocalization_mismatch');
  assert.equal(Object.hasOwn(r, 'token'), false);
});

test('full three-question drill, correct and wrong grading', async (t) => {
  const call = await connect(t);
  const { structuredContent: drill } = await call('get_root_drill', { root: 'سبح' });
  assert.equal(drill.status, 'ready');
  assert.equal(drill.questions.length, 3);
  for (const q of drill.questions) {
    assert.equal(q.choices.length, 3);
    assert.equal(Object.hasOwn(q, 'correct'), false);
    const grades = [];
    for (let choice = 1; choice <= 3; choice++) {
      grades.push((await call('check_root_answer', { root: 'سبح', question: q.number, choice })).structuredContent);
    }
    assert.equal(grades.filter((g) => g.correct).length, 1);
    assert.equal(grades.filter((g) => !g.correct).length, 2);
    const right = grades.find((g) => g.correct);
    assert.ok(q.choices.includes(right.answer));
    assert.ok(grades.every((g) => g.answer === right.answer));
  }
  const bad = await call('check_root_answer', { root: 'سبح', question: 8, choice: 1 });
  assert.equal(bad.isError, true);
});

test('CORS: allowlisted origin, rejected origin, no origin, preflight, stateless GET', async () => {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };

  const pre = await hit('/mcp', { method: 'OPTIONS', headers: {
    Origin: 'https://chatgpt.com', 'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'content-type,mcp-protocol-version' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://chatgpt.com');
  assert.match(pre.headers.get('Vary'), /Origin/);
  assert.match(pre.headers.get('Access-Control-Allow-Headers'), /MCP-Protocol-Version/i);
  assert.equal(pre.headers.get('Access-Control-Allow-Credentials'), null);

  const ok = await hit('/mcp', { method: 'POST', headers: { ...headers, Origin: 'https://chat.openai.com' }, body });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://chat.openai.com');
  assert.equal(ok.headers.get('Cache-Control'), 'no-store');

  const bad = await hit('/mcp', { method: 'POST', headers: { ...headers, Origin: 'https://evil.example' }, body });
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get('Access-Control-Allow-Origin'), null);
  const badPre = await hit('/mcp', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
  assert.equal(badPre.status, 403);

  const none = await hit('/mcp', { method: 'POST', headers, body });
  assert.equal(none.status, 200);
  assert.equal(none.headers.get('Access-Control-Allow-Origin'), null);

  const get = await hit('/mcp', { method: 'GET', headers: { Accept: 'text/event-stream' } });
  assert.equal(get.status, 405);
});

test('logs contain only method, path, status and timing (no bodies, inputs or query)', async (t) => {
  const lines = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    t.mock.method(console, level, (...args) => lines.push(args.map(String).join(' ')));
  }
  const secretQuery = 'سِرّ-QUERY-MARKER';
  const secretVerse = '77:77';
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'lookup_root_or_word', arguments: { query: secretQuery, verse: secretVerse } } });
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  await hit('/mcp?token=URL-SECRET', { method: 'POST', headers, body });
  await hit('/mcp', { method: 'POST', headers, body: '{not json BODY-MARKER' });
  await hit('/health?x=URL-SECRET');
  assert.equal(lines.length, 3);
  const dump = lines.join('\n');
  for (const marker of ['QUERY-MARKER', 'سِرّ', secretVerse, 'BODY-MARKER', 'URL-SECRET', 'lookup_root_or_word', 'tools/call']) {
    assert.equal(dump.includes(marker), false, marker);
  }
  for (const line of lines) {
    const entry = JSON.parse(line);
    assert.deepEqual(Object.keys(entry).sort(), ['method', 'ms', 'path', 'status']);
    assert.equal(typeof entry.ms, 'number');
  }
  assert.deepEqual(lines.map((l) => JSON.parse(l).path), ['/mcp', '/mcp', '/health']);
});

test('replays the ChatGPT connection sequence over raw HTTP', async (t) => {
  const lines = [];
  t.mock.method(console, 'log', (...a) => lines.push(a.join(' ')));
  const post = (body, headers = {}) => hit('/mcp', { method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers } });
  const clientInfo = { name: 'openai-mcp', version: '1.0.0' };

  // Discovery probes with no auth configured: clean JSON 404 (and no Origin header).
  for (const path of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp',
    '/.well-known/oauth-authorization-server', '/.well-known/openid-configuration', '/register']) {
    const res = await hit(path);
    assert.equal(res.status, 404, path);
    assert.match(res.headers.get('Content-Type'), /application\/json/);
    assert.deepEqual(await res.json(), { error: 'not_found' });
  }
  assert.equal((await hit('/mcp', { method: 'GET', headers: { Accept: 'text/event-stream' } })).status, 405);
  assert.equal((await hit('/mcp', { method: 'HEAD' })).status, 405);
  const pre = await hit('/mcp', { method: 'OPTIONS' });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), null);

  // initialize negotiates every supported revision and the newest for unknown ones.
  for (const [asked, expected] of [['2025-11-25', '2025-11-25'], ['2025-06-18', '2025-06-18'],
    ['2025-03-26', '2025-03-26'], ['2099-01-01', '2025-11-25']]) {
    const res = await post({ jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: asked, capabilities: {}, clientInfo } },
    { Accept: 'application/json, text/event-stream' });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('Content-Type'), /^application\/json/);
    assert.equal(res.headers.get('Mcp-Session-Id'), null, 'stateless: no session id');
    const { result } = await res.json();
    assert.equal(result.protocolVersion, expected);
    assert.ok(result.capabilities.tools);
  }

  // Accept headers other clients send must not produce 406.
  for (const accept of ['application/json', '*/*', 'text/event-stream', undefined]) {
    const res = await post({ jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo } },
    accept ? { Accept: accept } : {});
    assert.equal(res.status, 200, String(accept));
  }

  const v = { 'MCP-Protocol-Version': '2025-06-18' };
  const initialized = await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, v);
  assert.equal(initialized.status, 202);
  assert.equal(await initialized.text(), '');

  const list = await (await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, v)).json();
  assert.equal(list.result.tools.length, 5);
  for (const tool of list.result.tools) {
    assert.equal(tool.inputSchema.type, 'object');
    assert.equal(tool.outputSchema.type, 'object');
    assert.equal(tool.annotations.readOnlyHint, true);
    // Portable JSON Schema: no JS-only \p{...} regexes for non-JS validators.
    assert.equal(JSON.stringify(tool.inputSchema).includes('\\\\p{'), false, tool.name);
  }

  const call = await (await post({ jsonrpc: '2.0', id: 3, method: 'tools/call',
    params: { name: 'lookup_root_or_word', arguments: { query: 'يسبحون', verse: '21:33' } } }, v)).json();
  assert.equal(call.result.structuredContent.status, 'verse_token');
  assert.deepEqual(JSON.parse(call.result.content[0].text), call.result.structuredContent);

  // Browser preflight: reflects requested headers for an allowed origin.
  const cors = await hit('/mcp', { method: 'OPTIONS', headers: { Origin: 'https://chatgpt.com',
    'Access-Control-Request-Headers': 'content-type,authorization,mcp-protocol-version' } });
  assert.match(cors.headers.get('Access-Control-Allow-Headers'), /authorization/);

  for (const line of lines) {
    assert.deepEqual(Object.keys(JSON.parse(line)).sort(), ['method', 'ms', 'path', 'status']);
  }
});

test('drill responses carry data fields: question, correct, answer, score, total, final_message', async (t) => {
  const call = await connect(t);
  const expected = '[Keep practising in QariAI Arabic Roots](https://qariai.app/arabic-roots/app?utm_source=arabic_roots_plugin&utm_medium=mcp&utm_campaign=drill_end)';
  const { structuredContent: drill } = await call('get_root_drill', { root: 'سبح' });
  assert.equal(drill.questions_total, 3);
  assert.equal(drill.questions.length, 3);
  const { structuredContent: q1 } = await call('check_root_answer', { root: 'سبح', question: 1, choice: 1, score_so_far: 0 });
  assert.equal(q1.status, 'graded');
  assert.equal(q1.question, 1);
  assert.equal(q1.choice, 1);
  assert.equal(typeof q1.correct, 'boolean');
  assert.equal(typeof q1.answer, 'string');
  assert.equal(q1.questions_total, 3);
  assert.equal(q1.score, q1.correct ? 1 : 0);
  assert.equal(Object.hasOwn(q1, 'final_message'), false);
  assert.equal(Object.hasOwn(q1, 'drill_complete'), false);
  const noScore = await call('check_root_answer', { root: 'سبح', question: 2, choice: 1 });
  assert.equal(Object.hasOwn(noScore.structuredContent, 'score'), false);
  const last = await call('check_root_answer', { root: 'سبح', question: 3, choice: 3, score_so_far: 2 });
  assert.equal(last.structuredContent.correct, true);
  assert.equal(last.structuredContent.score, 3);
  assert.equal(last.structuredContent.drill_complete, true);
  assert.equal(last.structuredContent.final_message, expected);
  assert.equal(JSON.parse(last.content[0].text).final_message, expected);
  const wrong = await call('check_root_answer', { root: 'سبح', question: 3, choice: 1, score_so_far: 2 });
  assert.equal(wrong.structuredContent.correct, false);
  assert.equal(wrong.structuredContent.score, 2);
  assert.equal(wrong.structuredContent.final_message, expected);
  const { tools } = await call.listTools();
  assert.equal(tools.find((x) => x.name === 'check_root_answer').description,
    'Grade one numbered choice (1-3) for a question from a drill returned by get_root_drill. Returns whether the choice is correct, the correct answer, and, after question 3, an optional final_message with a link to further QariAI material.');
});

test('get_verse_morphology returns corpus words with roots, credit and no Quran text', async (t) => {
  const call = await connect(t);
  const { structuredContent: r } = await call('get_verse_morphology', { surah: 1, ayah: 1 });
  assert.equal(r.status, 'ok');
  assert.equal(r.word_count, 4);
  assert.equal(r.words[1].segments[0].root, 'أله');
  assert.match(r.credit, /Quranic Arabic Corpus/);
  assert.equal(JSON.stringify(r).includes('"form"'), false);
  const { structuredContent: bad } = await call('get_verse_morphology', { surah: 1, ayah: 8 });
  assert.equal(bad.status, 'verse_not_found');
});

test('find_verses_by_root counts, folds hamza spellings and pages', async (t) => {
  const call = await connect(t);
  const { structuredContent: a } = await call('find_verses_by_root', { root: 'سبح', limit: 5 });
  assert.equal(a.status, 'ok');
  assert.equal(a.occurrences.length, 5);
  assert.equal(a.next_offset, 5);
  assert.ok(a.total_occurrences > 50);
  const { structuredContent: b } = await call('find_verses_by_root', { root: 'امن' });
  const { structuredContent: c } = await call('find_verses_by_root', { root: 'أمن' });
  assert.equal(b.total_occurrences, c.total_occurrences);
  const { structuredContent: none } = await call('find_verses_by_root', { root: 'ببب' });
  assert.equal(none.status, 'root_not_found');
});

// Wording that addresses the assistant: instructions, requests, second person.
const INSTRUCTION = /\b(please|you|your|must|should|do not|don't|never|always|make sure|remember to)\b|^\s*(use|include|explain|cite|track|give|render|show|ask|wait|offer|avoid|add|say|state|mention|tell|report|check|pass|display|present|preserve|label|keep|proceed)\b|\bwould you\b|,\s*(then\s+)?(use|include|explain|cite|track|give|render|show|ask|wait|offer|avoid|add|say|state|mention|tell|report|check|pass|display|present|preserve|label)\b/i;
function sentences(text) {
  return String(text).split(/(?<=[.!?;:])\s+/).filter(Boolean);
}
function* strings(value) {
  if (typeof value === 'string') yield value;
  else if (Array.isArray(value)) for (const v of value) yield* strings(v);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) yield* strings(v);
}

test('tool descriptions and response payloads contain no instructions to the assistant', async (t) => {
  const call = await connect(t);
  const { tools } = await call.listTools();
  assert.equal(tools.length, 5);
  for (const tool of tools) {
    for (const sentence of sentences(tool.description)) {
      assert.doesNotMatch(sentence, INSTRUCTION, `${tool.name} description: ${sentence}`);
    }
    for (const [prop, schema] of Object.entries(tool.inputSchema.properties ?? {})) {
      if (schema.description) assert.doesNotMatch(schema.description, INSTRUCTION, `${tool.name}.${prop}`);
    }
  }
  const results = {
    lookup_verse: await call('lookup_root_or_word', { query: 'يسبحون', verse: '21:33' }),
    lookup_uncovered: await call('lookup_root_or_word', { query: 'نعبد', verse: '1:5' }),
    lookup_mismatch: await call('lookup_root_or_word', { query: 'يُسْبَحُونَ', verse: '21:33' }),
    lookup_none: await call('lookup_root_or_word', { query: 'زززز' }),
    drill: await call('get_root_drill', { root: 'سبح' }),
    drill_none: await call('get_root_drill', { root: 'زززز' }),
    check: await call('check_root_answer', { root: 'سبح', question: 3, choice: 3, score_so_far: 2 }),
    morphology: await call('get_verse_morphology', { surah: 1, ayah: 1 }),
    morphology_none: await call('get_verse_morphology', { surah: 1, ayah: 8 }),
    root: await call('find_verses_by_root', { root: 'سبح' }),
    root_none: await call('find_verses_by_root', { root: 'ببب' }),
  };
  for (const [name, { structuredContent: s, content }] of Object.entries(results)) {
    assert.equal(Object.hasOwn(s, 'usage'), false, `${name} has a usage field`);
    assert.equal(typeof s.scope_note, 'string', `${name} lacks scope_note`);
    assert.equal(JSON.parse(content[0].text).scope_note, s.scope_note);
    for (const text of strings(s)) {
      if (text === s.final_message) continue; // data: a link, not a sentence
      for (const sentence of sentences(text)) assert.doesNotMatch(sentence, INSTRUCTION, `${name}: ${sentence}`);
    }
  }
  const morphNote = 'Data is morphology annotation from the Quranic Arabic Corpus; it contains no translations, interpretations or tafsir.';
  for (const key of ['morphology', 'morphology_none', 'root', 'root_none']) {
    assert.equal(results[key].structuredContent.scope_note, morphNote);
    assert.equal(JSON.stringify(results[key].structuredContent).includes('final_message'), false);
  }
});

test('GET /favicon.png and /favicon.ico return the cached 64x64 PNG', async () => {
  for (const path of ['/favicon.png', '/favicon.ico']) {
    const res = await hit(path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('content-type'), 'image/png');
    assert.equal(res.headers.get('cache-control'), 'public, max-age=86400');
    const bytes = new Uint8Array(await res.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    assert.equal(view.getUint32(16), 64);
    assert.equal(view.getUint32(20), 64);
    assert.ok(bytes.length < 50 * 1024);
  }
  assert.equal((await hit('/favicon.png', { method: 'POST' })).status, 404);
});

test('HEAD /favicon.png and /favicon.ico match GET headers with no body', async () => {
  for (const path of ['/favicon.png', '/favicon.ico']) {
    const get = await hit(path);
    const head = await hit(path, { method: 'HEAD' });
    assert.equal(head.status, 200, path);
    assert.equal(head.headers.get('content-type'), 'image/png');
    assert.equal(head.headers.get('cache-control'), 'public, max-age=86400');
    const bytes = new Uint8Array(await get.arrayBuffer());
    assert.equal(head.headers.get('content-length'), String(bytes.length));
    assert.equal(get.headers.get('content-length'), String(bytes.length));
    assert.equal((await head.arrayBuffer()).byteLength, 0);
  }
  assert.equal((await hit('/favicon.png', { method: 'PUT' })).status, 404);
});

test('GET and HEAD /logo-512.png and /logo.png serve the 512x512 PNG', async () => {
  for (const path of ['/logo-512.png', '/logo.png']) {
    const get = await hit(path);
    assert.equal(get.status, 200, path);
    assert.equal(get.headers.get('content-type'), 'image/png');
    assert.equal(get.headers.get('cache-control'), 'public, max-age=86400');
    const bytes = new Uint8Array(await get.arrayBuffer());
    assert.ok(bytes.length > 0);
    assert.deepEqual([...bytes.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    assert.equal(view.getUint32(16), 512);
    assert.equal(view.getUint32(20), 512);
    const head = await hit(path, { method: 'HEAD' });
    assert.equal(head.status, 200, path);
    assert.equal(head.headers.get('content-type'), 'image/png');
    assert.equal(head.headers.get('content-length'), String(bytes.length));
    assert.equal((await head.arrayBuffer()).byteLength, 0);
  }
  assert.equal((await hit('/logo-512.png', { method: 'POST' })).status, 404);
});
