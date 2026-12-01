import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createMcpServer, VERSION } from './mcp-server.mjs';
import { FAVICON_PNG_BASE64 } from './favicon-data.ts';
import { LOGO_PNG_BASE64 } from './logo-data.ts';

export interface Env {
  /** Comma-separated browser Origin allowlist. Requests with no Origin are always allowed. */
  ALLOWED_ORIGINS?: string;
  /** Build version reported by /health. */
  BUILD_VERSION?: string;
  /** Exact plain-text token for OpenAI domain verification (set as a secret). */
  OPENAI_APPS_CHALLENGE?: string;
}

const ALLOW_METHODS = 'POST, OPTIONS';
const ALLOW_HEADERS = 'Content-Type, Accept, MCP-Protocol-Version';
// The SDK transport answers 406 unless Accept lists both types. Clients may send
// "application/json" only, "*/*" or nothing; this server only ever replies with JSON.
const MCP_ACCEPT = 'application/json, text/event-stream';

function allowedOrigins(env: Env): Set<string> {
  return new Set((env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean));
}

// The Worker cannot read static files, so the 64x64 favicon is embedded as base64.
let faviconCache: Uint8Array<ArrayBuffer> | undefined;
function faviconBytes(): Uint8Array<ArrayBuffer> {
  faviconCache ??= Uint8Array.from(atob(FAVICON_PNG_BASE64), (c) => c.charCodeAt(0));
  return faviconCache;
}

let logoCache: Uint8Array<ArrayBuffer> | undefined;
function logoBytes(): Uint8Array<ArrayBuffer> {
  logoCache ??= Uint8Array.from(atob(LOGO_PNG_BASE64), (c) => c.charCodeAt(0));
  return logoCache;
}

function pngResponse(request: Request, bytes: Uint8Array<ArrayBuffer>): Response {
  const headers = {
    'Content-Type': 'image/png',
    'Cache-Control': 'public, max-age=86400',
    'Content-Length': String(bytes.length),
  };
  // HEAD gets the same status and headers as GET, without a body.
  return new Response(request.method === 'HEAD' ? null : bytes, { headers });
}

function withCors(response: Response, origin: string | null): Response {
  const headers = new Headers(response.headers);
  headers.append('Vary', 'Origin');
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  return new Response(response.body, { status: response.status, headers });
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra },
  });
}

const ROOT_REDIRECT_URL = 'https://qariai.app/arabic-roots/plugin';

async function route(request: Request, env: Env, url: URL): Promise<Response> {
  const { pathname } = url;
  const origin = request.headers.get('Origin');
  const allowed = origin !== null && allowedOrigins(env).has(origin);
  const corsOrigin = allowed ? origin : null;

  if (origin !== null && !allowed && pathname === '/mcp') {
    return withCors(json({ error: 'origin_not_allowed' }, 403), null);
  }

  if (pathname === '/health' && request.method === 'GET') {
    return withCors(json({ status: 'ok', version: env.BUILD_VERSION ?? VERSION }), corsOrigin);
  }

  if (pathname === '/.well-known/openai-apps-challenge' && request.method === 'GET' && env.OPENAI_APPS_CHALLENGE) {
    return new Response(env.OPENAI_APPS_CHALLENGE, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  if ((pathname === '/favicon.ico' || pathname === '/favicon.png')
    && (request.method === 'GET' || request.method === 'HEAD')) {
    return pngResponse(request, faviconBytes());
  }

  if ((pathname === '/logo-512.png' || pathname === '/logo.png')
    && (request.method === 'GET' || request.method === 'HEAD')) {
    return pngResponse(request, logoBytes());
  }

  if (pathname === '/' && (request.method === 'GET' || request.method === 'HEAD')) {
    return new Response(null, { status: 302, headers: { Location: ROOT_REDIRECT_URL } });
  }

  if (pathname !== '/mcp') return withCors(json({ error: 'not_found' }, 404), corsOrigin);

  if (request.method === 'OPTIONS') {
    return withCors(new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Methods': ALLOW_METHODS,
        'Access-Control-Allow-Headers': request.headers.get('Access-Control-Request-Headers') || ALLOW_HEADERS,
        'Access-Control-Max-Age': '86400',
      },
    }), corsOrigin);
  }
  if (request.method !== 'POST') {
    // Stateless: no standalone SSE stream and no sessions to delete.
    return withCors(json({ error: 'method_not_allowed' }, 405, { Allow: 'POST, OPTIONS' }), corsOrigin);
  }

  const mcp = createMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  try {
    await mcp.connect(transport);
    const headers = new Headers(request.headers);
    headers.set('Accept', MCP_ACCEPT);
    const response = await transport.handleRequest(new Request(request, { headers }));
    // JSON-response mode is fully buffered, so the server can be closed now.
    const out = withCors(response, corsOrigin);
    out.headers.set('Cache-Control', 'no-store');
    await mcp.close();
    return out;
  } catch {
    return withCors(json({ error: 'internal_error' }, 500), corsOrigin);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const started = Date.now();
    const url = new URL(request.url);
    let response: Response;
    try {
      response = await route(request, env, url);
    } catch {
      response = json({ error: 'internal_error' }, 500);
    }
    // Log method, path (no query string), status and timing only. Never bodies or inputs.
    console.log(JSON.stringify({
      method: request.method,
      path: url.pathname,
      status: response.status,
      ms: Date.now() - started,
    }));
    return response;
  },
};
