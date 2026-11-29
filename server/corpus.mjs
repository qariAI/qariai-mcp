import corpus from './corpus-morphology.json' with { type: 'json' };
import { normalize } from './learning.mjs';

// Quranic Arabic Corpus morphology v0.4 (GPL). Annotation only; no Quran text.
export const CORPUS_CREDIT = 'Morphology: Quranic Arabic Corpus (Kais Dukes), GNU GPL, http://corpus.quran.com';
const TAGS = { N: 'noun', PN: 'proper noun', ADJ: 'adjective', V: 'verb', PRON: 'pronoun', P: 'preposition',
  CONJ: 'conjunction', DET: 'determiner', REL: 'relative pronoun', DEM: 'demonstrative pronoun', NEG: 'negation',
  ACC: 'accusative particle', COND: 'conditional', INTG: 'interrogative', T: 'time adverb', LOC: 'location adverb' };

// Fold hamza/alif variants so أمن, امن and ءمن all match the same root.
const fold = (value) => normalize(value).replace(/[أإآٱءؤئ]/g, 'ا');

const SURAH_MAX_AYAH = new Map();
for (const key of Object.keys(corpus.verses)) {
  const [s, a] = key.split(':').map(Number);
  SURAH_MAX_AYAH.set(s, Math.max(SURAH_MAX_AYAH.get(s) ?? 0, a));
}

const rootOccurrences = new Map(); // folded root -> [{ verse, word, lemma, tag }]
const rootDisplay = new Map();
for (const [verse, words] of Object.entries(corpus.verses)) {
  words.forEach((segments, index) => {
    for (const [tag, , lemma, root] of segments) {
      if (!root) continue;
      const key = fold(root);
      if (!rootOccurrences.has(key)) { rootOccurrences.set(key, []); rootDisplay.set(key, root); }
      rootOccurrences.get(key).push({ verse, word: index + 1, lemma, tag });
    }
  });
}

const segment = ([tag, pos, lemma, root, features]) => ({
  tag, ...(TAGS[tag] ? { tag_name: TAGS[tag] } : {}),
  ...(lemma ? { lemma } : {}), ...(root ? { root } : {}), features: features || undefined,
});

export function verseMorphology(surah, ayah) {
  const words = corpus.verses[`${surah}:${ayah}`];
  if (!words) {
    return { status: 'verse_not_found', surah, ayah,
      message: SURAH_MAX_AYAH.has(surah) ? `Surah ${surah} has ${SURAH_MAX_AYAH.get(surah)} ayahs.` : 'Surah must be 1–114.' };
  }
  return { status: 'ok', verse: `${surah}:${ayah}`, word_count: words.length,
    words: words.map((segments, index) => ({ word: index + 1, segments: segments.map(segment) })),
    source: corpus.meta.url, credit: CORPUS_CREDIT };
}

export function versesByRoot(root, limit = 50, offset = 0) {
  const key = fold(root);
  const all = rootOccurrences.get(key);
  if (!all) return { status: 'root_not_found', root: normalize(root), credit: CORPUS_CREDIT };
  const lemmaCounts = {};
  for (const { lemma } of all) lemmaCounts[lemma || '—'] = (lemmaCounts[lemma || '—'] ?? 0) + 1;
  return { status: 'ok', root: rootDisplay.get(key), total_occurrences: all.length,
    verse_count: new Set(all.map((o) => o.verse)).size, lemmas: lemmaCounts,
    offset, limit, occurrences: all.slice(offset, offset + limit),
    ...(offset + limit < all.length ? { next_offset: offset + limit } : {}),
    source: corpus.meta.url, credit: CORPUS_CREDIT };
}
