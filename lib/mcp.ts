import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { read, change, Unauthorized } from './db.ts';
import { tools, RuleError } from './commerce.ts';

export async function handleMcp(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin && origin !== process.env.APP_ORIGIN)
    return new Response('Invalid origin', { status: 403 });
  const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
  try {
    read(token);
  } catch (e) {
    if (e instanceof Unauthorized)
      return new Response('Bearer token required', {
        status: 401,
        headers: { 'WWW-Authenticate': 'Bearer' },
      });
    throw e;
  }
  const server = new McpServer({ name: 'twiggy-genie', version: '0.1.0' });
  for (const [name, tool] of Object.entries(tools)) {
    server.registerTool(
      name,
      { description: tool.description, inputSchema: tool.input, outputSchema: tool.output },
      async (args: unknown) => {
        try {
          const data = change(token, (s) => tool.call(s, args));
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(data) }],
            structuredContent: data,
          };
        } catch (e) {
          return {
            isError: true,
            content: [
              {
                type: 'text' as const,
                text: e instanceof RuleError ? e.message : 'Unable to complete that request.',
              },
            ],
          };
        }
      },
    );
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
