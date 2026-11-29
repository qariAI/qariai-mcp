// Builds server/corpus-morphology.json from the Quranic Arabic Corpus morphology file (v0.4).
// Usage: node scripts/build-corpus.mjs <path/to/quranic-corpus-morphology-0.4.txt>
// Keeps ONLY the corpus annotation (tag, lemma, root, features) keyed by verse and word.
// The Tanzil Quran text (CC BY-ND) is NOT copied: the per-segment "FORM" column is dropped.
import { readFileSync, writeFileSync } from 'node:fs';

const input = process.argv[2];
if (!input) { console.error('usage: node scripts/build-corpus.mjs <corpus.txt>'); process.exit(1); }
const lines = readFileSync(input, 'utf8').split(/\r?\n/);

// Buckwalter -> Arabic. Unknown symbols (digits, @ [ . , #) are dropped.
const BW = { "'": 'ء', '|': 'آ', '>': 'أ', '&': 'ؤ', '<': 'إ', '}': 'ئ', A: 'ا', b: 'ب', p: 'ة', t: 'ت', v: 'ث',
  j: 'ج', H: 'ح', x: 'خ', d: 'د', '*': 'ذ', r: 'ر', z: 'ز', s: 'س', $: 'ش', S: 'ص', D: 'ض', T: 'ط', Z: 'ظ',
  E: 'ع', g: 'غ', f: 'ف', q: 'ق', k: 'ك', l: 'ل', m: 'م', n: 'ن', h: 'ه', w: 'و', Y: 'ى', y: 'ي',
  F: 'ً', N: 'ٌ', K: 'ٍ', a: 'َ', u: 'ُ', i: 'ِ', '~': 'ّ', o: 'ْ', '^': 'ٓ', '`': 'ٰ', '{': 'ٱ' };
const arabic = (s) => [...s].map((c) => BW[c] ?? '').join('');
const rootArabic = (s) => [...s].map((c) => (c === 'A' ? 'أ' : BW[c] ?? '')).join('');

const header = [];
const verses = {};
let segments = 0;
for (const line of lines) {
  if (line.startsWith('#')) { header.push(line); continue; }
  const m = /^\((\d+):(\d+):(\d+):(\d+)\)\t([^\t]*)\t([^\t]*)\t(.*)$/.exec(line);
  if (!m) continue;
  const [, s, a, w, , , tag, feats] = m;
  const parts = feats.split('|');
  const lem = parts.find((p) => p.startsWith('LEM:'))?.slice(4);
  const root = parts.find((p) => p.startsWith('ROOT:'))?.slice(5);
  const rest = parts.filter((p) => !p.startsWith('LEM:') && !p.startsWith('ROOT:') && !p.startsWith('POS:')).join('|');
  const pos = parts.find((p) => p.startsWith('POS:'))?.slice(4);
  const verse = (verses[`${s}:${a}`] ??= []);
  const word = (verse[Number(w) - 1] ??= []);
  // [tag, pos, lemma, root, other features]; empty strings for absent parts.
  word.push([tag, pos ?? '', lem ? arabic(lem) : '', root ? rootArabic(root) : '', rest]);
  segments++;
}
const block = header.slice(0, header.findIndex((l, i) => i > 3 && /Tanzil Quran Text/.test(l)) - 2)
  .filter((l) => l.startsWith('#')).map((l) => l.replace(/^#\s?/, ''));
const out = {
  meta: {
    source: 'Quranic Arabic Corpus, morphology v0.4 (Kais Dukes)',
    url: 'http://corpus.quran.com',
    license: 'GNU General Public License',
    notice: block.join('\n'),
    gpl: "This data file is derived from the Quranic Arabic Corpus and is distributed under the GNU General Public License (version 3 or later), see http://www.gnu.org/licenses/gpl-3.0.html. It comes with no warranty. It was converted from the original text format; see scripts/build-corpus.mjs.",
    note: 'Annotation only (tag, part of speech, lemma, root, features). Lemmas and roots are converted from Buckwalter transliteration. Quran text is not included.',
    format: 'verses["s:a"][wordIndex-1] = [[tag, pos, lemma, root, features], ...segments]',
  },
  verses,
};
writeFileSync(new URL('../server/corpus-morphology.json', import.meta.url), JSON.stringify(out));
console.log(`verses=${Object.keys(verses).length} segments=${segments}`);
