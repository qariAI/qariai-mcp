import roots from './roots.json' with { type: 'json' };
import verseRecords from './verse-tokens.json' with { type: 'json' };

const source = 'https://qariai.app/arabic-roots/app';

export function normalize(value) {
  return value.normalize('NFKC').replace(/[\p{M}\sـ]/gu, '');
}

const rootIndex = new Map(roots.map((entry) => [normalize(entry.root), entry]));
const activeVerseTokens = verseRecords
  .filter(({ enabled, verification, token }) => enabled && verification.status === 'verified'
    && verification.by?.trim() && /^\d{4}-\d{2}-\d{2}$/.test(verification.date ?? '')
    && rootIndex.has(normalize(token.root)))
  .map(({ token }) => token);
const supportedVerseTokens = activeVerseTokens.map(({ verse, word }) => ({ verse, word }));

const headwords = new Map();
for (const entry of roots) {
  for (const word of entry.words) {
    const key = normalize(word.word);
    const matches = headwords.get(key) ?? [];
    matches.push({ root: entry.root, ...word });
    headwords.set(key, matches);
  }
}

function vocalizationMatches(query, word) {
  const segments = (value) => value.normalize('NFKC').replace(/[\sـ]/gu, '')
    .match(/\P{M}\p{M}*/gu) ?? [];
  if (/^\p{M}/u.test(query.normalize('NFKC').replace(/[\sـ]/gu, ''))) return false;
  const input = segments(query);
  const expected = segments(word);
  return input.length === expected.length && input.every((segment, index) => {
    const marks = segment.match(/\p{M}/gu) ?? [];
    return marks.every((mark) => expected[index].includes(mark));
  });
}

export function lookup(query, verse) {
  const key = normalize(query);
  if (verse) {
    const verseToken = !/\s/u.test(query.trim()) && activeVerseTokens.find(
      (token) => verse === token.verse && key === normalize(token.word),
    );
    if (!verseToken) {
      const coverage = supportedVerseTokens.map(({ word, verse }) => `${word} at ${verse}`).join('; ');
      return {
        status: 'verse_not_covered',
        verse,
        supported: supportedVerseTokens,
        message: `QariAI’s verified verse coverage: ${coverage || 'no tokens available'}. Would you like me to search the Arabic word in QariAI’s vocabulary catalog without the verse reference?`,
      };
    }
    if (!vocalizationMatches(query, verseToken.word)) {
      return { status: 'vocalization_mismatch', verse,
        message: 'The vowel marks supplied differ from the verified token. Please check the word and try again.' };
    }
    return { status: 'verse_token', token: verseToken, family: rootIndex.get(verseToken.root), familySource: source };
  }

  const root = rootIndex.get(key);
  const candidates = headwords.get(key) ?? [];
  const matches = candidates.filter((item) => vocalizationMatches(query, item.word));
  const hasMarks = /\p{M}/u.test(query.normalize('NFKC'));
  if (matches.length > 1 || (root && matches.length && !hasMarks)) {
    return { status: 'ambiguous', ...(root && !hasMarks ? { entry: root } : {}), matches, source };
  }
  if (matches.length) return { status: 'headword', matches, source };
  if (hasMarks && candidates.length) return { status: 'vocalization_mismatch', source };
  if (root) return { status: 'root', entry: root, source };
  return { status: 'not_found', source };
}

function getQuestions(root) {
  const entry = rootIndex.get(normalize(root));
  if (!entry) return [];
  const alternatives = roots.filter((item) => item.root !== entry.root && item.meaning !== entry.meaning);
  const sample = entry.words[0];
  if (!sample) return [];
  const otherWords = alternatives.map((item) => item.words[0]?.word)
    .filter((word) => word && !(headwords.get(normalize(word)) ?? []).some((match) => match.root === entry.root));

  return [
    { prompt: `Which root does the headword ${sample.word} belong to in the “${entry.meaning}” sense?`,
      choices: [alternatives[0].root, entry.root, alternatives[1].root], correct: 2 },
    { prompt: `What meaning does QariAI associate with the root ${entry.root}?`,
      choices: [entry.meaning, ...new Set(alternatives.map((item) => item.meaning))].slice(0, 3), correct: 1 },
    { prompt: `Which headword belongs to the root ${entry.root}?`,
      choices: [...new Set(otherWords)].slice(0, 2).concat(sample.word), correct: 3 },
  ];
}

export function startDrill(root) {
  const questions = getQuestions(root);
  if (!questions.length) return { status: 'root_not_found' };
  return { status: 'ready', root: normalize(root), source,
    questions: questions.map(({ prompt, choices }, index) => ({ number: index + 1, prompt, choices })) };
}

export function checkAnswer(root, question, choice) {
  const item = getQuestions(root)[question - 1];
  if (!item) return { status: 'question_not_found' };
  return { status: 'graded', correct: choice === item.correct, answer: item.choices[item.correct - 1] };
}
