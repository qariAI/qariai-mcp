import { createServer } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpServer } from './mcp-server.mjs';

export function createHttpServer() {
  return createServer(async (req, res) => {
    if (req.url === '/health' && req.method === 'GET') {
      res.writeHead(200).end('ok');
      return;
    }
    if (req.url !== '/mcp') {
      res.writeHead(404).end();
      return;
    }

    const mcp = createMcpServer();
    const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
    res.once('close', () => void mcp.close());
    try {
      await mcp.connect(transport);
      await transport.handleRequest(req, res);
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  createHttpServer().listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1');
}
