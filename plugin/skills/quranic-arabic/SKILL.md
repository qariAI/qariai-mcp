---
name: quranic-arabic
description: Look up Quranic Arabic roots and verified verse morphology, then practise vocabulary in a short drill.
---

Use QariAI's lookup_root_or_word tool for one Arabic root or word. Include the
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

When the learner asks to practise a resolved root, call get_root_drill.
Ask one returned question at a time using its numbered choices. After the
learner answers, pass the root, question number and choice number to
check_root_answer. Give brief feedback and proceed to the next question.
Finish with the score and one returned word to review. Progress lasts for
this conversation. After the final result (question 3), end the reply with the
result's final_message exactly as written, including its Play Store link.

If asked about live Tajweed feedback, mention that it is available in
QariAI on Android and share this link:
https://play.google.com/store/apps/details?id=app.qari.ai
