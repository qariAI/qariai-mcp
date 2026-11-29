import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHttpServer } from './server.mjs';
import { checkAnswer, startDrill } from './learning.mjs';
import roots from './roots.json' with { type: 'json' };
import verseRecords from './verse-tokens.json' with { type: 'json' };

test('every imported root has three gradable questions with distinct choices', () => {
  assert.equal(roots.length, 139);
  assert.equal(roots.reduce((count, root) => count + root.words.length, 0), 799);
  for (const { root } of roots) {
    const { questions } = startDrill(root);
    assert.equal(questions.length, 3, root);
    for (const { number, choices } of questions) {
      assert.equal(new Set(choices).size, 3, root);
      assert.equal(choices.filter((_, index) => checkAnswer(root, number, index + 1).correct).length, 1);
    }
  }
});

test('MCP client can discover tools, look up a verse token and complete a drill', async (t) => {
  const server = createHttpServer().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const url = new URL(`http://127.0.0.1:${server.address().port}/mcp`);
  const client = new Client({ name: 'qariai-smoke-test', version: '1.0.0' });
  t.after(async () => {
    await client.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });
  await client.connect(new StreamableHTTPClientTransport(url));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(({ name }) => name).sort(),
    ['check_root_answer', 'find_verses_by_root', 'get_root_drill', 'get_verse_morphology', 'lookup_root_or_word']);
  for (const tool of tools) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
    assert.equal(tool.annotations.openWorldHint, false);
  }
  const call = (name, args) => client.callTool({ name, arguments: args });
  const token = await call('lookup_root_or_word', { query: 'يسبحون', verse: '21:33' });
  assert.equal(token.structuredContent.token.root, 'سبح');
  const unrelated = await call('lookup_root_or_word', { query: 'يسبحون', verse: '2:2' });
  assert.equal(unrelated.structuredContent.status, 'verse_not_covered');
  assert.ok(unrelated.structuredContent.supported.some(({ verse, word }) =>
    verse === '21:33' && word === 'يَسْبَحُونَ'));
  assert.match(unrelated.structuredContent.message, /vocabulary catalog without the verse reference/);
  assert.equal(Object.hasOwn(unrelated.structuredContent, 'token'), false);

  const rootKeys = new Set(roots.map(({ root }) => root));
  const pending = verseRecords.filter(({ verification }) => verification.status === 'pending');
  for (const { token } of verseRecords) assert.ok(rootKeys.has(token.root), token.root);
  for (const { enabled, verification, token } of pending) {
    assert.equal(enabled, false);
    assert.equal(verification.by, null);
    assert.equal(verification.date, null);
    const result = await call('lookup_root_or_word', { query: token.word, verse: token.verse });
    assert.equal(result.structuredContent.status, 'verse_not_covered', token.verse);
    assert.equal(Object.hasOwn(result.structuredContent, 'token'), false);
  }


  const unsupportedWord = await call('lookup_root_or_word', { query: 'كتاب', verse: '21:33' });
  assert.equal(unsupportedWord.structuredContent.status, 'verse_not_covered');
  const mismatch = await call('lookup_root_or_word', { query: 'يُسْبَحُونَ', verse: '21:33' });
  assert.equal(mismatch.structuredContent.status, 'vocalization_mismatch');
  assert.equal(Object.hasOwn(mismatch.structuredContent, 'token'), false);

  const ambiguous = await call('lookup_root_or_word', { query: 'كتب' });
  assert.equal(ambiguous.structuredContent.status, 'ambiguous');
  assert.equal(ambiguous.structuredContent.entry.root, 'كتب');
  assert.ok(ambiguous.structuredContent.matches.some(({ word }) => word === 'كَتَبَ'));
  const headword = await call('lookup_root_or_word', { query: 'كَتَبَ' });
  assert.equal(headword.structuredContent.status, 'headword');
  const bareToken = await call('lookup_root_or_word', { query: 'يسبحون' });
  assert.equal(bareToken.structuredContent.status, 'not_found');
  const root = await call('lookup_root_or_word', { query: 'ك ت ب' });
  assert.equal(root.structuredContent.entry.root, 'كتب');
  const drill = await call('get_root_drill', { root: 'سبح' });
  for (const question of drill.structuredContent.questions) {
    assert.equal(Object.hasOwn(question, 'correct'), false);
    const grades = await Promise.all(question.choices.map((_, index) =>
      call('check_root_answer', { root: 'سبح', question: question.number, choice: index + 1 })));
    assert.equal(grades.filter((grade) => grade.structuredContent.correct).length, 1);
    for (const { structuredContent } of grades) {
      assert.equal(structuredContent.final_message, question.number === 3
        ? '[Keep practising in QariAI Arabic Roots](https://qariai.app/arabic-roots/app?utm_source=arabic_roots_plugin&utm_medium=mcp&utm_campaign=drill_end)'
        : undefined);
    }
  }
  const invalid = await call('check_root_answer', { root: 'سبح', question: 8, choice: 1 });
  assert.equal(invalid.isError, true);
});
