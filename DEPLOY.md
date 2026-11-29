# Deploying the QariAI Roots MCP Worker (Windows PowerShell)

Run everything from the `server` folder. Requires Node.js 22.18+ and a Cloudflare
account that owns the `qariai.app` zone. Nothing here has been deployed yet.

## 0. Install and test locally

```powershell
cd server
```

```powershell
npm ci
```

```powershell
npm test
```

```powershell
npm run typecheck
```

```powershell
npm run deploy:dry
```

## 1. Log in to Cloudflare

```powershell
npx wrangler login
```

```powershell
npx wrangler whoami
```

## 2. Deploy to a workers.dev staging URL

This creates a separate Worker named `qariai-roots-mcp-staging`. Wrangler prints its
URL (`https://qariai-roots-mcp-staging.<your-subdomain>.workers.dev`).

```powershell
npm run deploy:staging
```

Set the staging URL in a variable (replace the placeholder):

```powershell
$QariMcpBase = 'https://qariai-roots-mcp-staging.<your-subdomain>.workers.dev'
```

Optional, only when OpenAI gives you the domain-verification token (stored as a secret, never in git):

```powershell
npx wrangler secret put OPENAI_APPS_CHALLENGE --name qariai-roots-mcp-staging
```

## 3. Verify staging with the MCP Inspector CLI

Make PowerShell pass Arabic correctly first:

```powershell
chcp 65001; [Console]::OutputEncoding = [Text.Encoding]::UTF8; $OutputEncoding = [Text.Encoding]::UTF8
```

Health (expect 200 and `{"status":"ok","version":"0.5.0"}`):

```powershell
curl.exe -i "$QariMcpBase/health"
```

Tool list (expect 3 tools, each readOnlyHint true, destructiveHint false, openWorldHint false):

```powershell
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/list
```

21:33 lookup (expect status `verse_token`, root سبح):

```powershell
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/call --tool-name lookup_root_or_word --tool-arg 'query=يسبحون' --tool-arg 'verse=21:33'
```

Pending verse 1:5 (expect `verse_not_covered`, no token, word-only offer in the message):

```powershell
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/call --tool-name lookup_root_or_word --tool-arg 'query=نعبد' --tool-arg 'verse=1:5'
```

Conflicting vowel mark (expect `vocalization_mismatch`, no token):

```powershell
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/call --tool-name lookup_root_or_word --tool-arg 'query=يُسْبَحُونَ' --tool-arg 'verse=21:33'
```

Word-only lookup (expect `headword` or `ambiguous` vocabulary data):

```powershell
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/call --tool-name lookup_root_or_word --tool-arg 'query=كِتَاب'
```

Full drill (expect `ready` with 3 questions, 3 choices each, no answer key):

```powershell
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/call --tool-name get_root_drill --tool-arg 'root=سبح'
```

Correct grading (question 1, choice 2; expect `correct: true`):

```powershell
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/call --tool-name check_root_answer --tool-arg 'root=سبح' --tool-arg 'question=1' --tool-arg 'choice=2'
```

Wrong grading (question 1, choice 1; expect `correct: false` and the same `answer`):

```powershell
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/call --tool-name check_root_answer --tool-arg 'root=سبح' --tool-arg 'question=1' --tool-arg 'choice=1'
```

CORS: allowed origin (expect 204 and `Access-Control-Allow-Origin: https://chatgpt.com`):

```powershell
curl.exe -i -X OPTIONS "$QariMcpBase/mcp" -H "Origin: https://chatgpt.com" -H "Access-Control-Request-Method: POST" -H "Access-Control-Request-Headers: content-type,mcp-protocol-version"
```

CORS: unapproved origin (expect 403, no Allow-Origin header):

```powershell
curl.exe -i -X OPTIONS "$QariMcpBase/mcp" -H "Origin: https://evil.example"
```

Logs (live): only `{method, path, status, ms}` lines should appear. Run the Inspector calls above while this tails:

```powershell
npx wrangler tail qariai-roots-mcp-staging --format json
```

## 4. Attach the custom domain mcp.qariai.app (only after staging passes and you approve)

First check that no DNS record, route, Custom Domain or Access policy already uses the hostname
(Cloudflare dashboard → qariai.app → DNS, and Workers & Pages → Settings → Domains & Routes,
and Zero Trust → Access). A Custom Domain cannot be created over an existing CNAME for that name.

```powershell
npx wrangler deployments list --name qariai-roots-mcp
```

Deploy the production Worker and attach the domain (Cloudflare creates DNS and TLS):

```powershell
npx wrangler deploy --name qariai-roots-mcp --domain mcp.qariai.app
```

Re-run section 3 against the permanent URL:

```powershell
$QariMcpBase = 'https://mcp.qariai.app'
```

## 4b. Redeploy after code changes

Redeploy both Workers so staging and production run the same code, then re-run section 3.

```powershell
npm run deploy:staging
```

```powershell
npx wrangler deploy --name qariai-roots-mcp --domain mcp.qariai.app
```

Raw-HTTP handshake check (expect 200 for each Accept value, `protocolVersion` 2025-11-25, and no `Mcp-Session-Id` header):

```powershell
curl.exe -i "$QariMcpBase/mcp" -H "Content-Type: application/json" -H "Accept: */*" -d '{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{\"protocolVersion\":\"2025-11-25\",\"capabilities\":{},\"clientInfo\":{\"name\":\"probe\",\"version\":\"1\"}}}'
```

Auth discovery probe (expect 404 with JSON `{"error":"not_found"}`):

```powershell
curl.exe -i "$QariMcpBase/.well-known/oauth-protected-resource"
```

## 5. Rollback

```powershell
npx wrangler deployments list --name qariai-roots-mcp
```

```powershell
npx wrangler rollback --name qariai-roots-mcp
```

## Configuration

- `ALLOWED_ORIGINS` (wrangler.toml `[vars]`): comma-separated browser Origin allowlist. Requests with no
  Origin (ChatGPT's backend, the Inspector CLI, curl) are always accepted. Unlisted origins get 403 on `/mcp`.
- `OPENAI_APPS_CHALLENGE` (secret): served as plain text at `/.well-known/openai-apps-challenge`; 404 when unset.
- `BUILD_VERSION`: reported by `/health`.
