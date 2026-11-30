# QariAI Quranic Arabic plugin

**QariAI Arabic Roots gives your AI assistant complete, verified Quranic Arabic Corpus morphology for all 6,236 verses (about 128,000 segments), plus root occurrence counts across the whole Quran, which an assistant cannot reproduce reliably from memory.**

Five read-only tools:

- `get_verse_morphology`: returns every word of a verse with its segments, tags, lemmas, roots and features.
- `find_verses_by_root`: returns how often a root occurs in the Quran, a lemma breakdown and where it appears.
- `lookup_root_or_word`: looks up one Arabic root or word in the QariAI vocabulary catalog.
- `get_root_drill`: returns three multiple-choice questions for a catalog root.
- `check_root_answer`: grades one drill answer and returns whether it is correct, the correct answer, the running score (when `score_so_far` is given) and, after question 3, a `final_message` link to further QariAI material.

Data notices: the corpus data (`server/corpus-morphology.json`) is covered by
[server/CORPUS-NOTICE.md](server/CORPUS-NOTICE.md) (GNU GPL, with credit to the Quranic Arabic
Corpus, http://corpus.quran.com). The vocabulary catalog (`server/roots.json` and related files)
is separate and covered by [server/CATALOG-NOTICE.md](server/CATALOG-NOTICE.md).

This archive contains the plugin submission files and a separate public,
read-only MCP server. No Android, Firebase, or QariAI proxy integration
is needed to run this prototype.

## Use with other clients

Remote MCP server, Streamable HTTP, no authentication: `https://mcp.qariai.app/mcp`

**Claude Code**

```sh
claude mcp add --transport http qariai-arabic-roots https://mcp.qariai.app/mcp
```

**Cursor** (`~/.cursor/mcp.json` or `.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "qariai-arabic-roots": {
      "url": "https://mcp.qariai.app/mcp"
    }
  }
}
```

**VS Code** (`.vscode/mcp.json`)

```json
{
  "servers": {
    "qariai-arabic-roots": {
      "type": "http",
      "url": "https://mcp.qariai.app/mcp"
    }
  }
}
```

**Grok** (custom connector): add a custom connector and enter only the URL
`https://mcp.qariai.app/mcp`. No headers or credentials are needed.

Morphology data: Quranic Arabic Corpus v0.4 (Kais Dukes, http://corpus.quran.com),
GNU General Public License. See [server/CORPUS-NOTICE.md](server/CORPUS-NOTICE.md).

## Local verification

Use Node.js 22 or later.

```sh
cd server
npm ci
npm test
npm start
```

All five tools are read-only and operate on bundled data. Tool descriptions and responses are
purely descriptive: each response carries a `scope_note` stating what its data is, and no field
tells the assistant what to do.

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

**Corpus morphology (all verses).** `get_verse_morphology` and `find_verses_by_root` use the
Quranic Arabic Corpus morphology v0.4 for all 6,236 verses. Lemmas and roots are converted from
the corpus's Buckwalter transliteration. No Quran text, translation or interpretation is returned.

**Vocabulary catalog and drills.** The catalog snapshot comes from
https://qariai.app/arabic-roots/app and contains 139 roots and 799 headwords. Glosses, patterns
and parts of speech are imported teaching data and have not been exhaustively reviewed against the
Qur’an. The server omits imported frequency counts, example sentences and first-occurrence claims.
`lookup_root_or_word` with a verse reference returns a verse reading only for verified word–verse
pairs listed in [server/verse-tokens.json](server/verse-tokens.json); other pairs are reported as
not covered. For any verse, use `get_verse_morphology`.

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
