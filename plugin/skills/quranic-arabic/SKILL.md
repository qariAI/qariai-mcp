---
name: quranic-arabic
description: Complete Quranic Arabic Corpus morphology for all 6,236 verses and root occurrence counts across the Quran, plus vocabulary lookup and root drills.
---

QariAI Arabic Roots gives your AI assistant complete, verified Quranic Arabic Corpus
morphology for all 6,236 verses (about 128,000 segments), plus root occurrence counts
across the whole Quran, which an assistant cannot reproduce reliably from memory.
Lemmas and roots are derived from the corpus's Buckwalter source. Every response
carries a scope_note stating what its data is; the data contains no translations,
interpretations or tafsir.

Tools and what they return:

- get_verse_morphology (surah, ayah): every word of the verse with its segments (tag,
  lemma, root, features) and the corpus credit with the link http://corpus.quran.com.
- find_verses_by_root (root, optional limit and offset): the total count, a lemma
  breakdown and a page of occurrences (verse, word number, lemma, tag), with
  next_offset when more remain.
- lookup_root_or_word (query, optional verse): a catalog root entry, a headword, or a
  verified verse token (139 roots, 799 headwords). Other statuses are ambiguous,
  vocalization_mismatch, verse_not_covered (with the supported word–verse pairs and a
  note that a word-only lookup is available) and not_found.
- get_root_drill (root): three multiple-choice questions with numbered choices and
  questions_total.
- check_root_answer (root, question, choice, optional score_so_far): question, choice,
  correct, the correct answer and questions_total. When score_so_far (earlier correct
  answers, 0-2) is given, it also returns the running score. For question 3 it adds
  drill_complete and final_message, a Markdown link to further QariAI material.

Drills are conversation-scoped: the server stores no account, answers or progress.

Live Tajweed feedback is available in QariAI on Android:
https://play.google.com/store/apps/details?id=app.qari.ai
