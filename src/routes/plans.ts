import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { readPlan, listVersions, getPlanFilePath } from '../storage/plan-store.js';
import { contentHash } from '../storage/content-hash.js';
import { isPending, getPendingMessage, allPending } from '../feedback/pending.js';
import { allWorkspaces } from '../storage/workspace-registry.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const overlayDir = join(__dirname, '..', 'overlay');

const overlayCSS = readFileSync(join(overlayDir, 'annotation-overlay.css'), 'utf-8');
const overlayJS = readFileSync(join(overlayDir, 'annotation-overlay.js'), 'utf-8');

const router = Router();

router.get('/plans', async (_req, res) => {
   const pendingIds = allPending();
   const workspaces = await allWorkspaces();
   res.json({ pending: pendingIds, workspaces });
});

router.get('/plans/:planId', async (req, res) => {
   const { planId } = req.params;
   const versionParam = req.query.version as string | undefined;

   try {
      let html: string;

      if (versionParam) {
         const filePath = await getPlanFilePath(planId);
         const dir = dirname(filePath);
         const versionFile = join(dir, `${planId}.v${versionParam}.html`);
         html = await readFile(versionFile, 'utf-8');
      } else {
         html = await readPlan(planId);
      }

      const filePath = await getPlanFilePath(planId);
      const versions = await listVersions(planId);
      const feedbackPending = isPending(planId);
      const feedbackMessage = getPendingMessage(planId);
      const hash = contentHash(html);

      const wrapped = wrapWithOverlay(html, {
         planId,
         filePath,
         versions,
         feedbackPending,
         feedbackMessage,
         readOnly: !!versionParam,
         hash,
         currentVersion: versionParam || null,
      });

      res.type('html').send(wrapped);
   } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      res.status(404).json({ error: message });
   }
});

interface WrapOptions {
   planId: string;
   filePath: string;
   versions: { version: number; modifiedAt: string }[];
   feedbackPending: boolean;
   feedbackMessage?: string;
   readOnly: boolean;
   hash: string;
   currentVersion: string | null;
}

function wrapWithOverlay(html: string, opts: WrapOptions): string {
   const currentSelected = !opts.currentVersion ? ' selected' : '';
   const currentOption = `<option value="current"${currentSelected}>Current</option>`;

   const versionOptionsWithSelected = opts.versions
      .map((v) => {
         const sel = (opts.currentVersion === String(v.version)) ? ' selected' : '';
         return `<option value="${v.version}"${sel}>v${v.version} — ${v.modifiedAt.slice(0, 19)}</option>`;
      })
      .join('');

   const versionDropdown = opts.versions.length > 0
      ? `<select id="af-version-select" onchange="if(this.value==='current')window.location=window.location.pathname;else window.location='?version='+this.value">${currentOption}${versionOptionsWithSelected}</select>`
      : '';

   const submitButton = (opts.feedbackPending && !opts.readOnly)
      ? '<button id="af-submit-btn" onclick="window.__afSubmitFeedback()">Submit Feedback</button>'
      : '';

   const messageBar = opts.feedbackMessage
      ? `<div id="af-message">${escapeHtml(opts.feedbackMessage)}</div>`
      : '';

   const readOnlyBadge = opts.readOnly
      ? '<span id="af-readonly-badge">Read-only</span>'
      : '';

   const historyToggle = !opts.readOnly
      ? '<button id="af-history-toggle">Show stale notes</button>'
      : '';

   return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Plan: ${escapeHtml(opts.planId)}</title>
<style>${overlayCSS}</style>
</head>
<body>
<div id="af-overlay-bar">
   <span class="af-path">${escapeHtml(opts.filePath)}</span>
   ${versionDropdown}
   ${historyToggle}
   ${readOnlyBadge}
   ${messageBar}
</div>
${html}
${submitButton}
<script>
window.__afPlanId = ${JSON.stringify(opts.planId)};
window.__afContentHash = ${JSON.stringify(opts.hash)};
window.__afReadOnly = ${opts.readOnly};
</script>
<script>${overlayJS}</script>
</body>
</html>`;
}

function escapeHtml(str: string): string {
   return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export { router as planRoutes };
