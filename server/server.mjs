import { createServer } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { lookup, startDrill, checkAnswer } from './learning.mjs';

const arabic = z.string().trim().min(1).max(80).regex(/^[\p{Script=Arabic}\p{M}\sـ]+$/u);
const rootInput = arabic.max(24);
const choiceNumber = z.number().int().min(1).max(3);
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

function result(data) {
  return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] };
}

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

    const mcp = new McpServer({ name: 'qariai-roots', version: '0.3.0' });
    mcp.registerTool('lookup_root_or_word', {
      title: 'Look up an Arabic root or word',
      description: 'Look up one Arabic root or word in the QariAI vocabulary catalog. Include the requested surah:ayah for verse-specific morphology. Only verified word–verse pairs return a verse reading. The result can report an unsupported pair, conflicting vowel marks, ambiguous matches, or no catalog match.',
      inputSchema: { query: arabic, verse: z.string().regex(/^\d{1,3}:\d{1,3}$/).optional() },
      annotations,
    }, ({ query, verse }) => result(lookup(query, verse)));

    mcp.registerTool('get_root_drill', {
      title: 'Start an Arabic root drill',
      description: 'When the learner asks to practise and the Arabic root is resolved, retrieve three multiple-choice questions. This creates no server-side session or saved progress.',
      inputSchema: { root: rootInput },
      annotations,
    }, ({ root }) => result(startDrill(root)));

    mcp.registerTool('check_root_answer', {
      title: 'Check a root drill answer',
      description: 'Grade one numbered choice (1–3) after the learner answers. Use the root and question number from the displayed drill. Returns correctness and the correct answer. Track the score in the conversation.',
      inputSchema: { root: rootInput, question: choiceNumber, choice: choiceNumber },
      annotations,
    }, ({ root, question, choice }) => result(checkAnswer(root, question, choice)));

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
