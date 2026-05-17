import { randomUUID } from 'node:crypto';
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { registerTools } from './tools/register.js';
import { planRoutes } from './routes/plans.js';
import { feedbackRoutes } from './routes/feedback.js';
import { annotationRoutes } from './routes/annotations.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { apiRoutes } from './routes/api.js';
const AI_FEEDBACK_PORT = parseInt(process.env.AI_FEEDBACK_PORT ?? '3005', 10);
const sessions = new Map();
function createMcpServer() {
    const server = new McpServer({
        name: 'ai-feedback',
        version: '0.1.0',
    });
    registerTools(server);
    return server;
}
const app = express();
app.use(express.json());
app.use(planRoutes);
app.use(feedbackRoutes);
app.use(annotationRoutes);
app.use(dashboardRoutes);
app.use(apiRoutes);
app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
});
app.all('/mcp', async (req, res) => {
    const sessionId = req.headers['mcp-session-id'];
    if (sessionId && sessions.has(sessionId)) {
        const transport = sessions.get(sessionId);
        await transport.handleRequest(req, res, req.body);
        return;
    }
    if (req.method === 'POST') {
        const isInit = Array.isArray(req.body)
            ? req.body.some((msg) => isInitializeRequest(msg))
            : isInitializeRequest(req.body);
        if (isInit) {
            const transport = new StreamableHTTPServerTransport({
                sessionIdGenerator: () => randomUUID(),
                onsessioninitialized: (id) => {
                    sessions.set(id, transport);
                },
            });
            transport.onclose = () => {
                if (transport.sessionId) {
                    sessions.delete(transport.sessionId);
                }
            };
            const server = createMcpServer();
            await server.connect(transport);
            await transport.handleRequest(req, res, req.body);
            return;
        }
    }
    res.status(400).json({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Bad Request: No valid session' },
        id: null,
    });
});
const httpServer = app.listen(AI_FEEDBACK_PORT, () => {
    console.info(`ai-feedback MCP server listening on http://localhost:${AI_FEEDBACK_PORT}/mcp`);
});
process.on('SIGINT', async () => {
    console.info('Shutting down...');
    httpServer.close();
    for (const [id, t] of sessions) {
        await t.close();
        sessions.delete(id);
    }
    process.exit(0);
});
//# sourceMappingURL=index.js.map