# QariAI MCP deployment plan

Deploy a dedicated public, read-only Worker named qariai-roots-mcp. Use
https://mcp.qariai.app/mcp as the permanent Streamable HTTP endpoint.
The Worker entry point (server/worker.ts, server/wrangler.toml) is implemented and
tested locally; it uses the MCP SDK's web-standard Streamable HTTP transport
(stateless, JSON responses) instead of the `agents` package. Deployment steps are in
[DEPLOY.md](DEPLOY.md). The existing Node runner remains as a local harness.

## Build and stage

1. Extract the three existing tool registrations into a shared MCP server
   factory. Reuse the existing lookup, drill, grading and versioned data
   from the Node prototype. Keep the Node HTTP adapter for local tests.
2. Create a Worker Fetch entry point. Dispatch /mcp to Cloudflare Agents'
   stateless createMcpHandler with route /mcp and a fresh MCP server
   from the factory for each request. Bundle the vocabulary and verse
   records during build. This design needs no authentication, storage,
   Durable Objects, or app backend integration.
3. Serve GET /health with HTTP 200 and a minimal JSON response containing
   status and build version. Return 404 for unrelated routes. Reserve
   /.well-known/openai-apps-challenge for the exact plain-text token
   supplied during OpenAI domain verification.
4. Pin Wrangler and the adapter dependencies, then run npm ci, npm test,
   npx wrangler dev, and a Wrangler dry run against the staged adapter.
   Confirm the Worker runtime loads the bundled data and tools. Deploy
   first to a separate staging Worker and run the checks below against
   its HTTPS URL.
5. After staging passes and deployment is approved, attach mcp.qariai.app
   as a Custom Domain on the dedicated production Worker. Check for an
   existing DNS record, route, Custom Domain or Access policy before
   changing anything. Cloudflare provisions DNS and TLS for the Custom
   Domain. Repeat the same verification on the permanent hostname.
   Keep the previously passing Worker version available for rollback.

## HTTP and CORS

- Use Streamable HTTP on /mcp. Let the adapter handle MCP POST and any
  supported MCP methods. A stateless server may return 405 for GET
  when it does not provide a standalone SSE stream. Use /health for
  uptime checks.
- The Inspector CLI or local proxy uses server-to-server HTTP and needs
  no browser CORS permission. If direct browser testing is needed,
  allow only the actual approved testing origin in configuration.
  Check Origin on /mcp, reject unknown browser origins, and accept
  requests with no Origin. Verify the production scanner's behavior
  separately when connecting it.
- Handle OPTIONS for allowed origins with 204, the exact origin in
  Access-Control-Allow-Origin, Vary: Origin, and an allowlist for the
  requested MCP methods and headers. Allow Content-Type and
  MCP-Protocol-Version for browser POST and include Accept if requested.
  Apply the same origin headers to actual responses, including errors.
  Omit credentials and session headers for this stateless service.
- Keep /mcp uncached. Apply request limits at the edge and avoid logging
  request bodies or query content. Keep browser challenges and login
  redirects off the public MCP endpoint.

## Verify before connecting ChatGPT

Run the checks first against staging and then against the permanent
endpoint. Use a Node version supported by the current MCP Inspector.
The examples below use PowerShell.

```powershell
$QariMcpBase = 'https://mcp.qariai.app'
curl.exe -i "$QariMcpBase/health"
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/list
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/call --tool-name lookup_root_or_word --tool-arg 'query=يسبحون' --tool-arg 'verse=21:33'
npx @modelcontextprotocol/inspector --cli "$QariMcpBase/mcp" --transport http --method tools/call --tool-name lookup_root_or_word --tool-arg 'query=نعبد' --tool-arg 'verse=1:5'
```

The health route should return 200 over valid HTTPS. The tools list
should contain lookup_root_or_word, get_root_drill and check_root_answer,
all explicitly read-only, non-destructive and closed-world. The 21:33
call should return the verified token and root سبح. The 1:5 candidate
should return verse_not_covered with the word-only lookup offer.

In the Inspector UI, connect via Streamable HTTP to the same URL.
Call get_root_drill with root سبح, then check_root_answer using a
question number and one of its choices as JSON numbers. Verify the
reported correct answer against the displayed choices. Check that
يُسْبَحُونَ with verse 21:33 returns vocalization_mismatch. Also test
a word-only lookup for كِتَاب and confirm it returns vocabulary data.
If browser CORS is configured, exercise OPTIONS and POST with the
approved origin and with an unapproved one.

Proceed to the ChatGPT connection only after the permanent endpoint
passes these checks. Deployment and live Inspector verification are
pending.

## References

- [Cloudflare stateless MCP guide](https://developers.cloudflare.com/agents/model-context-protocol/guides/remote-mcp-server/)
- [Cloudflare Worker Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [MCP Inspector CLI](https://github.com/modelcontextprotocol/inspector/blob/main/clients/cli/README.md)
