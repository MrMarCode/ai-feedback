# ai-feedback

MCP server for iterative plan creation with visual HTML output and
inline user feedback. An AI creates and refines HTML plan documents
while a human reviews them in-browser with annotation tools.

## Quickstart

```bash
npm install
npm run dev
```

The server starts at `http://localhost:3005`. Override with
`AI_FEEDBACK_PORT`.

## Endpoints

| Endpoint | Description |
| --- | --- |
| `POST /mcp` | MCP Streamable HTTP transport |
| `GET /dashboard` | Dashboard UI (auto-refreshes) |
| `GET /` | Redirects to `/dashboard` |
| `GET /plans` | JSON: pending feedback + workspace map |
| `GET /plans/:planId` | Serve plan with annotation overlay |
| `GET /plans/:planId?version=N` | Serve historical version (read-only) |
| `POST /plans/:planId/feedback` | Submit feedback (unblocks `get_feedback`) |
| `GET /plans/:planId/annotations` | Load saved annotations |
| `PUT /plans/:planId/annotations` | Auto-save annotations |
| `GET /api/dashboard-config` | Dashboard config (display names, preferences) |
| `PUT /api/workspaces/:path/name` | Set workspace display name |
| `DELETE /api/workspaces/:path` | Remove workspace from dashboard |
| `PUT /api/plan-preferences` | Save plan preferences (max 5000 chars) |
| `GET /health` | Health check |

## MCP Tools

| Tool | Description |
| --- | --- |
| `init_plan` | Get user preferences — **call before** `create_plan` |
| `create_plan` | Create a new HTML plan document |
| `read_plan` | Read plan content with line numbers |
| `update_plan` | Find/replace edits (batch all edits in one call) |
| `get_feedback` | Create version backup, then block until user submits feedback |

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `AI_FEEDBACK_PORT` | `3005` | Server port |
| `AI_FEEDBACK_DIR` | `.ai-feedback` | Storage directory name within workspace |

## MCP Client Configuration

### Windsurf

Add to `~/.codeium/windsurf/mcp_config.json`:

```json
{
   "mcpServers": {
      "ai-feedback": {
         "serverUrl": "http://localhost:3005/mcp"
      }
   }
}
```

[Windsurf MCP docs](https://docs.windsurf.com/windsurf/cascade/mcp)

### VS Code

Add to `.vscode/mcp.json` (or `MCP: Open User Configuration` for
global access):

```json
{
   "servers": {
      "ai-feedback": {
         "type": "http",
         "url": "http://localhost:3005/mcp"
      }
   }
}
```

[VS Code MCP docs](https://code.visualstudio.com/docs/copilot/customization/mcp-servers)

## Storage

Plans are stored project-locally:

```
{workspacePath}/.ai-feedback/plans/{planId}.html        # current
{workspacePath}/.ai-feedback/plans/{planId}.v1.html     # backup v1
{workspacePath}/.ai-feedback/plans/{planId}.v2.html     # backup v2
{workspacePath}/.ai-feedback/plans/{planId}.annotations.json
```

The workspace registry at `~/.ai-feedback/workspaces.json` maps each
`planId` to its `workspacePath`. Dashboard config (display names,
plan preferences) is stored at `~/.ai-feedback/dashboard-config.json`.

## Testing

```bash
npm test
```
