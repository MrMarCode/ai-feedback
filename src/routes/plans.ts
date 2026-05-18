import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import { readPlan, listVersions, getPlanFilePath } from '../storage/plan-store.js';
import { contentHash } from '../storage/content-hash.js';
import { isPending, getPendingMessage, allPending } from '../feedback/pending.js';
import { allWorkspaces, lookupWorkspace } from '../storage/workspace-registry.js';
import { getDashboardConfig } from '../storage/dashboard-config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const overlayDir = join(__dirname, '..', 'overlay');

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

      let previousHtml: string | null = null;
      const dir = dirname(filePath);
      if (versionParam && versions.length > 0) {
         const vNum = parseInt(versionParam, 10);
         const prevVersion = versions.find(function(v) { return v.version === vNum - 1; });
         if (prevVersion) {
            const prevFile = join(dir, `${planId}.v${prevVersion.version}.html`);
            try { previousHtml = await readFile(prevFile, 'utf-8'); } catch {}
         }
      } else if (!versionParam && versions.length > 0) {
         const latestVersion = versions[versions.length - 1]!;
         const prevFile = join(dir, `${planId}.v${latestVersion.version}.html`);
         try { previousHtml = await readFile(prevFile, 'utf-8'); } catch {}
      }

      const wsPath = await lookupWorkspace(planId);
      const workspaceName = wsPath ? basename(wsPath) : planId;
      const dashConfig = await getDashboardConfig();

      const wrapped = wrapWithOverlay(html, {
         planId,
         filePath,
         workspaceName,
         versions,
         feedbackPending,
         feedbackMessage,
         readOnly: !!versionParam,
         hash,
         currentVersion: versionParam || null,
         previousHtml,
         sttEnabled: dashConfig.sttEnabled,
         sttShortcut: dashConfig.sttShortcut,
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
   workspaceName: string;
   versions: { version: number; modifiedAt: string }[];
   feedbackPending: boolean;
   feedbackMessage?: string;
   readOnly: boolean;
   hash: string;
   currentVersion: string | null;
   previousHtml: string | null;
   sttEnabled: boolean;
   sttShortcut: string;
}

function wrapWithOverlay(html: string, opts: WrapOptions): string {
   const versionOptions = opts.versions.length > 0
      ? opts.versions.map((v) => {
         const sel = (opts.currentVersion === String(v.version)) ? ' selected' : '';
         return `<option value="${v.version}"${sel}>v${v.version} — ${v.modifiedAt.slice(0, 19)}</option>`;
      }).join('')
      : '';

   const currentSelected = !opts.currentVersion ? ' selected' : '';
   const hasVersions = opts.versions.length > 0;

   let versionSelectHTML = '';
   if (hasVersions) {
      versionSelectHTML = `<select class="select select-xs select-bordered" onchange="if(this.value==='current')window.location=window.location.pathname;else window.location='?version='+this.value">`
         + `<option value="current"${currentSelected}>Current</option>`
         + versionOptions
         + '</select>';
   }

   const config = {
      planId: opts.planId,
      contentHash: opts.hash,
      readOnly: opts.readOnly,
      workspaceName: opts.workspaceName,
      feedbackPending: opts.feedbackPending,
      feedbackMessage: opts.feedbackMessage || null,
      sttEnabled: opts.sttEnabled,
      sttShortcut: opts.sttShortcut,
      versionOptions: versionSelectHTML,
      previousHtml: opts.previousHtml,
   };

   const injection = `
<script>window.__afConfig = ${JSON.stringify(config).replace(/<\//g, '<\\/')};<\/script>
<script>${overlayJS}<\/script>`;

   if (/<\/body>/i.test(html)) {
      return html.replace(/<\/body>/i, `${injection}\n</body>`);
   }

   return html + injection;
}


export { router as planRoutes };
