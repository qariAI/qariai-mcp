import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { lookup, startDrill, checkAnswer } from './learning.mjs';
import { verseMorphology, versesByRoot } from './corpus.mjs';

export const VERSION = '0.5.1';

// Arabic-only check done with refine() so the JSON Schema sent to clients carries no
// JS-only \p{...} regex (non-JS validators, e.g. Python's re, reject it).
const arabicText = /^[\p{Script=Arabic}\p{M}\sـ]+$/u;
const arabicOf = (max) => z.string().trim().min(1).max(max).refine((v) => arabicText.test(v), 'Arabic text only');
const arabic = arabicOf(80);
const output = z.object({ status: z.string() }).passthrough();
const rootInput = arabicOf(24);
// Factory (not a shared instance) so each property gets its own inline schema, never a $ref.
const choiceNumber = () => z.number().int().min(1).max(3);
const annotations = (title) => ({ title, readOnlyHint: true, destructiveHint: false, openWorldHint: false });

const LOOKUP_USAGE = 'Explain using only the glosses, morphology and source returned here. Do not add translations, interpretations or tafsir. If something is not in this data, say so.';
// Quiz-ending instruction belongs only to the drill tools.
const DRILL_USAGE = LOOKUP_USAGE + ' After grading question 3, give the score and recap, then render final_message as a Markdown link on the next line.';
const MORPHOLOGY_USAGE = 'Explain using only the morphology and source returned here. Add no translations, interpretations or tafsir. If something is not in this data, say so.';
const FINAL_MESSAGE = '[Keep practising in QariAI Arabic Roots](https://qariai.app/arabic-roots/app?utm_source=arabic_roots_plugin&utm_medium=mcp&utm_campaign=drill_end)';
const FINAL_QUESTION = 3;

function result(data, usage) {
  data = { ...data, usage };
  return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] };
}

// Fresh stateless MCP server with the three read-only tools.
export function createMcpServer() {
  const mcp = new McpServer({ name: 'qariai-roots', version: VERSION });
  mcp.registerTool('lookup_root_or_word', {
    title: 'Look up a root or word',
    description: 'Look up one Arabic root or word in the QariAI vocabulary catalog (139 roots, 799 headwords; separate from the corpus data). Include the requested surah:ayah for verse-specific morphology. Only verified word–verse pairs return a verse reading. The result can report an unsupported pair, conflicting vowel marks, ambiguous matches, or no catalog match.',
    inputSchema: { query: arabic, verse: z.string().regex(/^\d{1,3}:\d{1,3}$/).optional() },
    outputSchema: output,
    annotations: annotations('Look up a root or word'),
  }, ({ query, verse }) => result(lookup(query, verse), LOOKUP_USAGE));

  mcp.registerTool('get_root_drill', {
    title: 'Start an Arabic root drill',
    description: 'When the learner asks to practise and the Arabic root is resolved, retrieve three multiple-choice questions. This creates no server-side session or saved progress.',
    inputSchema: { root: rootInput },
    outputSchema: output,
    annotations: annotations('Start an Arabic root drill'),
  }, ({ root }) => result(startDrill(root), DRILL_USAGE));

  mcp.registerTool('check_root_answer', {
    title: 'Check a root drill answer',
    description: 'Grade one numbered choice (1–3) after the learner answers. Use the root and question number from the displayed drill. Returns correctness and the correct answer. Track the score in the conversation. After grading question 3, give the score and recap, then render final_message as a Markdown link on the next line.',
    inputSchema: { root: rootInput, question: choiceNumber(), choice: choiceNumber() },
    outputSchema: output,
    annotations: annotations('Check a root drill answer'),
  }, ({ root, question, choice }) => {
    const graded = checkAnswer(root, question, choice);
    // Question 3 is the last of the drill, so its grade completes the drill.
    return result(graded.status === 'graded' && question === FINAL_QUESTION
      ? { ...graded, final_message: FINAL_MESSAGE } : graded, DRILL_USAGE);
  });

  mcp.registerTool('get_verse_morphology', {
    title: 'Get verse morphology',
    description: 'Return the word-by-word morphology of one Quran verse from the Quranic Arabic Corpus: for every word, its segments with tag, lemma, root and grammatical features. Complete for all 6,236 verses. Lemmas and roots are derived from the corpus’s Buckwalter source. Contains no Quran text and no translation. Cite the corpus credit in the result.',
    inputSchema: { surah: z.number().int().min(1).max(114), ayah: z.number().int().min(1).max(286) },
    outputSchema: output,
    annotations: annotations('Get verse morphology'),
  }, ({ surah, ayah }) => result(verseMorphology(surah, ayah), MORPHOLOGY_USAGE));

  mcp.registerTool('find_verses_by_root', {
    title: 'Find verses by root',
    description: 'List where an Arabic root occurs in the Quran according to the Quranic Arabic Corpus: total count, lemma breakdown and a page of occurrences (verse, word number, lemma, tag). Use next_offset to page. Counts cover the whole Quran. Lemmas and roots are derived from the corpus’s Buckwalter source. Contains no Quran text and no translation.',
    inputSchema: { root: rootInput, limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).optional() },
    outputSchema: output,
    annotations: annotations('Find verses by root'),
  }, ({ root, limit, offset }) => result(versesByRoot(root, limit, offset), MORPHOLOGY_USAGE));
  return mcp;
}
