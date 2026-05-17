import { randomUUID } from 'node:crypto';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import * as z from 'zod/v4';
import { createPlan, readPlan, readAnnotations, backupCurrentVersion, writePlan } from '../storage/plan-store.js';
import { contentHash } from '../storage/content-hash.js';
import { waitForFeedback } from '../feedback/pending.js';
import { getPlanPreferences } from '../storage/dashboard-config.js';

function formatLines(html: string, offset?: number, limit?: number, search?: string): { content: string; totalLines: number } {
   const allLines = html.split('\n');
   const totalLines = allLines.length;

   let numbered = allLines.map((line, i) => ({ num: i + 1, text: line }));

   if (search) {
      const term = search.toLowerCase();
      numbered = numbered.filter((l) => l.text.toLowerCase().includes(term));
   } else {
      const start = (offset ?? 1) - 1;
      const end = limit ? start + limit : numbered.length;
      numbered = numbered.slice(start, end);
   }

   const content = numbered.map((l) => `${l.num}→${l.text}`).join('\n');
   return { content, totalLines };
}

export function registerTools(server: McpServer): void {
   server.registerTool(
      'create_plan',
      {
         title: 'Create Plan',
         description: [
            'Creates a new plan document from HTML content.',
            'Writes pure HTML to {workspacePath}/{dirName}/plans/{planId}.html.',
            'Requires workspacePath on first call for a workspace;',
            'the server registers it so subsequent tools only need planId.',
            'If planId is omitted, one is auto-generated.',
            'Call init_plan first to get user preferences before generating HTML.',
            'Returns { planId, filePath }.',
         ].join(' '),
         inputSchema: z.object({
            html: z.string().describe('Full HTML content for the plan'),
            planId: z.string().optional().describe('Plan identifier; auto-generated if omitted'),
            workspacePath: z.string().describe('Absolute path to the project root'),
         }),
      },
      async ({ html, planId, workspacePath }) => {
         const id = planId ?? randomUUID().slice(0, 8);
         const meta = await createPlan(id, html, workspacePath);
         return {
            content: [{ type: 'text', text: JSON.stringify({ planId: meta.planId, filePath: meta.filePath }) }],
         };
      },
   );

   server.registerTool(
      'read_plan',
      {
         title: 'Read Plan',
         description: [
            'Reads plan content at the specified planId.',
            'Returns lines in cat -n format with → delimiters.',
            'Optionally specify offset (1-indexed start line) and limit to read portions of large plans.',
            'Use search to return only matching lines with their original line numbers.',
            'Also returns active annotations tied to the current content hash.',
            'Returns { content, totalLines, annotations }.',
         ].join(' '),
         inputSchema: z.object({
            planId: z.string().describe('Plan identifier'),
            offset: z.number().int().min(1).optional().describe('1-indexed start line'),
            limit: z.number().int().min(1).optional().describe('Number of lines to return'),
            search: z.string().optional().describe('Return only lines containing this term'),
         }),
      },
      async ({ planId, offset, limit, search }) => {
         const html = await readPlan(planId);
         const { content, totalLines } = formatLines(html, offset, limit, search);
         const hash = contentHash(html);
         const allAnnotations = await readAnnotations(planId);
         const annotations = allAnnotations.filter((a) => a.contentHash === hash);

         return {
            content: [{ type: 'text', text: JSON.stringify({ content, totalLines, annotations }) }],
         };
      },
   );

   server.registerTool(
      'update_plan',
      {
         title: 'Update Plan',
         description: [
            'Performs one or more find/replace edits on an existing plan.',
            'Takes planId and an edits array of { old, new } pairs applied sequentially.',
            'IMPORTANT: Include ALL edits in a single call — each call overwrites the plan.',
            'Versions are only created when get_feedback is called, NOT on each update.',
            'Atomic — if any old string is not found, the entire operation fails and no changes are written.',
            'Marks stale annotations when the content hash changes.',
            'Returns { planId, filePath, appliedEdits }.',
         ].join(' '),
         inputSchema: z.object({
            planId: z.string().describe('Plan identifier'),
            edits: z.array(z.object({
               old: z.string().describe('Text to find (must be unique in the plan)'),
               new: z.string().describe('Replacement text'),
            })).min(1).describe('Array of find/replace edits applied sequentially'),
         }),
      },
      async ({ planId, edits }) => {
         let html = await readPlan(planId);

         for (let i = 0; i < edits.length; i++) {
            const { old: oldStr, new: newStr } = edits[i]!;
            const idx = html.indexOf(oldStr);
            if (idx === -1) {
               return {
                  content: [{
                     type: 'text',
                     text: JSON.stringify({
                        error: `Edit ${i + 1} failed: old string not found in plan`,
                        editIndex: i,
                     }),
                  }],
                  isError: true,
               };
            }

            const secondIdx = html.indexOf(oldStr, idx + 1);
            if (secondIdx !== -1) {
               return {
                  content: [{
                     type: 'text',
                     text: JSON.stringify({
                        error: `Edit ${i + 1} failed: old string is not unique (found at positions ${idx} and ${secondIdx})`,
                        editIndex: i,
                     }),
                  }],
                  isError: true,
               };
            }

            html = html.slice(0, idx) + newStr + html.slice(idx + oldStr.length);
         }

         const meta = await writePlan(planId, html);

         return {
            content: [{
               type: 'text',
               text: JSON.stringify({
                  planId: meta.planId,
                  filePath: meta.filePath,
                  appliedEdits: edits.length,
               }),
            }],
         };
      },
   );

   server.registerTool(
      'get_feedback',
      {
         title: 'Get Feedback',
         description: [
            'Requests feedback on a plan and blocks until the user submits it.',
            'Creates a versioned backup of the plan before serving it for review.',
            'The plan is served at /plans/{planId} with the annotation overlay injected at serve-time.',
            'The dashboard shows a notification when feedback is pending.',
            'The tool call never times out — it resolves when the user clicks "Submit Feedback".',
            'Collects text annotations, embedded input values, and the user\'s message.',
            'Returns { annotations, inputValues, submittedAt, version }.',
         ].join(' '),
         inputSchema: z.object({
            planId: z.string().describe('Plan identifier'),
            message: z.string().optional().describe('Prompt displayed to the user'),
         }),
      },
      async ({ planId, message }) => {
         const version = await backupCurrentVersion(planId);
         const payload = await waitForFeedback(planId, message);
         return {
            content: [{ type: 'text', text: JSON.stringify({ ...payload, version }) }],
         };
      },
   );

   server.registerTool(
      'init_plan',
      {
         title: 'Init Plan',
         description: [
            'Returns plan creation instructions and user preferences.',
            'MUST be called before create_plan to get the user\'s',
            'plan formatting preferences and any workspace-specific context.',
            'Returns { preferences: string | null }.',
         ].join(' '),
         inputSchema: z.object({
            planId: z.string().optional().describe('Optional plan identifier for future per-plan context'),
         }),
      },
      async () => {
         const preferences = await getPlanPreferences();
         return {
            content: [{
               type: 'text',
               text: JSON.stringify({
                  preferences: preferences || null,
               }),
            }],
         };
      },
   );
}
