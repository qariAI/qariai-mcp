---
name: quranic-arabic
description: Complete Quranic Arabic Corpus morphology for all 6,236 verses and root occurrence counts across the Quran, plus vocabulary lookup and root drills.
---

Use get_verse_morphology and find_verses_by_root for questions about the grammar
of a verse or how a root is used in the Quran. They give your AI assistant complete,
verified Quranic Arabic Corpus morphology for all 6,236 verses (about 128,000
segments), plus root occurrence counts across the whole Quran, which an assistant
cannot reproduce reliably from memory. Lemmas and roots are derived from the
corpus's Buckwalter source.

Use QariAI's lookup_root_or_word tool for one Arabic root or word from the
vocabulary catalog (139 roots, 799 headwords). Include the
verse reference when the learner asks about a word in an ayah. If they give
only a verse reference, ask which word they want to explore.

Use the tool's returned roots, glosses, forms and references for explanations.
For a verse token, use its contextual gloss, exact Arabic and source. Present
root-family entries as related vocabulary. Preserve the displayed Arabic and
its vowel marks. For an ambiguous result, offer only the returned analyses
and ask for clarification. For a conflicting spelling or vowel marks, ask
the learner to check their input. For no catalog match, state that the
catalog has no match. Avoid inferred roots, meanings, verse readings and
reconstructed ayah text.

For verse_not_covered, use the returned message to state exactly which
word–verse pair is supported and offer a word-only catalog lookup. Wait for
the learner to accept the offer before calling lookup_root_or_word without
a verse. Label any resulting explanation as a catalog headword analysis.

For the grammar of every word in a verse, call get_verse_morphology with the
surah and ayah. To see where a root occurs in the Quran, call find_verses_by_root
(page with next_offset). Report only the returned tags, lemmas, roots, features
and counts, add no translations or interpretation, and credit the Quranic Arabic
Corpus (http://corpus.quran.com) in your answer.

When the learner asks to practise a resolved root, call get_root_drill.
Ask one returned question at a time using its numbered choices. After the
learner answers, pass the root, question number and choice number to
check_root_answer. Give brief feedback and proceed to the next question.
After grading question 3, show the score and a short recap with one returned
word to review. Render final_message as a Markdown link on its own line directly
below the recap. Progress lasts for this conversation.

If asked about live Tajweed feedback, mention that it is available in
QariAI on Android and share this link:
https://play.google.com/store/apps/details?id=app.qari.ai
