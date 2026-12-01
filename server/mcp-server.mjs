import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { lookup, startDrill, checkAnswer } from './learning.mjs';
import { verseMorphology, versesByRoot } from './corpus.mjs';

export const VERSION = '0.5.7';

// Arabic-only check done with refine() so the JSON Schema sent to clients carries no
// JS-only \p{...} regex (non-JS validators, e.g. Python's re, reject it).
const arabicText = /^[\p{Script=Arabic}\p{M}\sـ]+$/u;
const arabicOf = (max) => z.string().trim().min(1).max(max).refine((v) => arabicText.test(v), 'Arabic text only');
const arabic = arabicOf(80);
const output = z.object({ status: z.string() }).passthrough();
const rootInput = arabicOf(24);
// Shared argument docs (descriptive only: format, example, limits, defaults).
const ROOT_DOC = 'Arabic root letters, 1-24 characters, Arabic script only. Spaces, vowel marks and tatweel are ignored, so "ك ت ب" and "كتب" are the same root. Example: "ك ت ب".';
const QUESTION_DOC = 'Number of the drill question being answered, an integer from 1 to 3. Example: 2.';
const CHOICE_DOC = 'Number of the chosen answer option, an integer from 1 to 3. Example: 1.';
// Factory (not a shared instance) so each property gets its own inline schema, never a $ref.
const choiceNumber = () => z.number().int().min(1).max(3);
// zod 3 emitted `additionalProperties: false` for tool arguments; zod 4 omits it for non-strict objects. Restore it
// in the JSON Schema only: parsing still strips unknown keys exactly as before (not .strict()).
const args = (shape) => z.object(shape).meta({ additionalProperties: false });
const annotations = (title) => ({ title, readOnlyHint: true, destructiveHint: false, openWorldHint: false });

// Descriptive notes of what each tool's data is. They state facts about the data and give the assistant no instructions.
const LOOKUP_NOTE = 'Data is from the QariAI vocabulary catalog (glosses, patterns, parts of speech) and a short list of verified verse tokens; it contains no tafsir or interpretations.';
const DRILL_NOTE = 'Drill content is derived from the QariAI vocabulary catalog. The server stores no session or progress.';
const MORPHOLOGY_NOTE = 'Data is morphology annotation from the Quranic Arabic Corpus; it contains no translations, interpretations or tafsir.';
const FINAL_MESSAGE = '[Keep practising in QariAI Arabic Roots](https://qariai.app/arabic-roots/app?utm_source=arabic_roots_plugin&utm_medium=mcp&utm_campaign=drill_end)';
const FINAL_QUESTION = 3;

function result(data, scope_note) {
  data = { ...data, scope_note };
  return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] };
}

// Fresh stateless MCP server with the three read-only tools.
export function createMcpServer() {
  const mcp = new McpServer({ name: 'qariai-roots', version: VERSION });
  mcp.registerTool('lookup_root_or_word', {
    title: 'Look up a root or word',
    description: 'Look up one Arabic root or word in the QariAI vocabulary catalog (139 roots, 799 headwords; separate from the corpus data), optionally with a surah:ayah reference. Returns the matching root entry, headword or verified verse token, or a status for an unsupported word–verse pair, conflicting vowel marks, ambiguous matches or no catalog match. Verse readings are returned only for verified word–verse pairs.',
    inputSchema: args({
      query: arabic.describe('Arabic root or word to look up, 1-80 characters, Arabic script only. Vowel marks and tatweel are optional; a root may be written with spaces. Examples: "ك ت ب" (root), "يسبحون" (word).'),
      verse: z.string().regex(/^\d{1,3}:\d{1,3}$/).optional()
        .describe('Optional Quran verse reference as surah:ayah, each part 1-3 digits. Example: "21:33". When omitted, the lookup is against the catalog only; when given, a verse token is returned only for verified word-verse pairs.'),
    }),
    outputSchema: output,
    annotations: annotations('Look up a root or word'),
  }, ({ query, verse }) => result(lookup(query, verse), LOOKUP_NOTE));

  mcp.registerTool('get_root_drill', {
    title: 'Start an Arabic root drill',
    description: 'Return three multiple-choice questions for one Arabic root in the QariAI catalog. Call it when a learner wants to practise a root. Creates no server-side session or saved progress.',
    inputSchema: args({ root: rootInput.describe(ROOT_DOC + ' Only roots in the QariAI catalog (139 roots) return a drill.') }),
    outputSchema: output,
    annotations: annotations('Start an Arabic root drill'),
  }, ({ root }) => result(startDrill(root), DRILL_NOTE));

  mcp.registerTool('check_root_answer', {
    title: 'Check a root drill answer',
    description: 'Grade one numbered choice (1-3) for a question from a drill returned by get_root_drill. Returns whether the choice is correct, the correct answer, and, after question 3, an optional final_message with a link to further QariAI material.',
    inputSchema: args({
      root: rootInput.describe(ROOT_DOC + ' The root of the drill being answered.'),
      question: choiceNumber().describe(QUESTION_DOC),
      choice: choiceNumber().describe(CHOICE_DOC),
      score_so_far: z.number().int().min(0).max(2).optional()
        .describe('Number of earlier questions in this drill answered correctly (0-2), used to compute the running score. Optional; when omitted, no score is returned. Example: 1.'),
    }),
    outputSchema: output,
    annotations: annotations('Check a root drill answer'),
  }, ({ root, question, choice, score_so_far }) => {
    const graded = checkAnswer(root, question, choice);
    if (graded.status !== 'graded') return result(graded, DRILL_NOTE);
    const data = { ...graded, question, choice, questions_total: FINAL_QUESTION };
    if (score_so_far !== undefined) data.score = score_so_far + (graded.correct ? 1 : 0);
    // Question 3 is the last of the drill, so its grade completes the drill.
    if (question === FINAL_QUESTION) { data.drill_complete = true; data.final_message = FINAL_MESSAGE; }
    return result(data, DRILL_NOTE);
  });

  mcp.registerTool('get_verse_morphology', {
    title: 'Get verse morphology',
    description: 'Return the word-by-word morphology of one Quran verse from the Quranic Arabic Corpus: for every word, its segments with tag, lemma, root and grammatical features. Covers all 6,236 verses. Lemmas and roots are derived from the corpus’s Buckwalter source. Contains no Quran text and no translation. Call it when the grammar or roots of a specific verse are needed.',
    inputSchema: args({
      surah: z.number().int().min(1).max(114).describe('Surah (chapter) number, an integer from 1 to 114. Example: 2.'),
      ayah: z.number().int().min(1).max(286).describe('Ayah (verse) number within the surah, an integer from 1 to 286 (surah 2, the longest, has 286 verses). Example: 255.'),
    }),
    outputSchema: output,
    annotations: annotations('Get verse morphology'),
  }, ({ surah, ayah }) => result(verseMorphology(surah, ayah), MORPHOLOGY_NOTE));

  mcp.registerTool('find_verses_by_root', {
    title: 'Find verses by root',
    description: 'List where an Arabic root occurs in the Quran according to the Quranic Arabic Corpus: total count, lemma breakdown and a page of occurrences (verse, word number, lemma, tag), paged with limit and offset; next_offset is returned when more remain. Counts cover the whole Quran. Lemmas and roots are derived from the corpus’s Buckwalter source. Contains no Quran text and no translation. Call it when the usage or frequency of a root is needed.',
    inputSchema: args({
      root: rootInput.describe(ROOT_DOC + ' Hamza and alif variants are treated as equal.'),
      limit: z.number().int().min(1).max(100).optional()
        .describe('Maximum number of occurrences returned in this page, an integer from 1 to 100. Defaults to 50. Example: 20.'),
      offset: z.number().int().min(0).optional()
        .describe('Number of occurrences to skip, an integer of 0 or more. Defaults to 0. The next page starts at the next_offset value returned by the previous result. Example: 50.'),
    }),
    outputSchema: output,
    annotations: annotations('Find verses by root'),
  }, ({ root, limit, offset }) => result(versesByRoot(root, limit, offset), MORPHOLOGY_NOTE));
  return mcp;
}
