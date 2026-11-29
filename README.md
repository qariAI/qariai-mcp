# QariAI Quranic Arabic plugin prototype

This archive contains the plugin submission files and a separate public,
read-only MCP server. No Android, Firebase, or QariAI proxy integration
is needed to run this prototype.

## Local verification

Use Node.js 22 or later.

```sh
cd server
npm ci
npm test
npm start
```

The tools are `lookup_root_or_word`, `get_root_drill`, `check_root_answer`,
`get_verse_morphology` and `find_verses_by_root`. All are read-only and operate on
bundled data.

## Quranic Arabic Corpus data

`server/corpus-morphology.json` is derived from the Quranic Arabic Corpus
morphology v0.4 (Kais Dukes, http://corpus.quran.com, GNU General Public License).
It holds annotation only (tag, part of speech, lemma, root, features) for all 6,236
verses; the Tanzil Quran text is not copied. This derived data file is released under
the GPL; the corpus copyright notice is kept in its `meta.notice`. Rebuild it with
`node scripts/build-corpus.mjs <quranic-corpus-morphology-0.4.txt>`. Tool output
carries the corpus credit and link.

The MCP endpoint is http://127.0.0.1:3000/mcp and the health endpoint is
http://127.0.0.1:3000/health. The tests exercise an actual MCP client connection,
tool discovery, verse-specific lookup, input validation and drill grading.

## Content coverage

The vocabulary snapshot comes from https://qariai.app/arabic-roots/app
and contains 139 roots and 799 headwords. Glosses, patterns and parts of speech
are imported teaching data. The server deliberately omits imported frequency
counts, example sentences and first-occurrence claims. Headwords can include
general Arabic vocabulary. The imported vocabulary has not been exhaustively
reviewed against the Qur’an.

The pilot includes one independently checked verse token, يَسْبَحُونَ
(21:33:11), with its Quranic Arabic Corpus morphology reference. Other
verse-specific queries name that supported word and offer a word-only
catalog lookup. A word-only lookup cannot establish a verse reading. Verse candidates and verification metadata live in
[server/verse-tokens.json](server/verse-tokens.json). All ten candidates are
disabled and pending teacher verification. To enable an approved token,
confirm its exact spelling, gloss, root and source, record the verifier and
verification date (YYYY-MM-DD), set status to verified and enabled to true,
then test and redeploy. This is a data-only edit. The existing 21:33 record
credits the prior source check. The server returns no reconstructed ayah text.

Drills are conversation-scoped. The server does not require an account or
store answers. Live Tajweed feedback is linked to the QariAI Android app.

## Cloudflare deployment plan

See [CLOUDFLARE-DEPLOYMENT.md](CLOUDFLARE-DEPLOYMENT.md) for the design and
[DEPLOY.md](DEPLOY.md) for the exact PowerShell deployment commands. The Worker
entry is `server/worker.ts`; `npm test` exercises it locally.

## Node deployment and directory test

Deploy the server as a separate Node service behind HTTPS. Use npm ci
--omit=dev at build time and npm start at runtime. Set HOST=0.0.0.0 in
a container and set PORT to the runtime's assigned port. Route /mcp on the
intended permanent host to the service. Keep /health available to the
hosting platform. Set request limits at the hosting edge and avoid logging
request bodies.

The included qariai-plugin-submission.zip has the manifest, MCP connection
and coaching skill at its root. It points to https://mcp.qariai.app/mcp.
Confirm that address and verify tool discovery before uploading it under
With MCP in the OpenAI submission portal. The portal's review and listing
checks must still be completed.

Try: “Explain the root of يَسْبَحُونَ in 21:33, then quiz me.” Confirm that the
answer includes س ب ح and the verse source, then displays one question at
a time. Also try “What is the root of كَاتِب?” and an unsupported verse
reference. Verify the workflow in ChatGPT before submitting.
