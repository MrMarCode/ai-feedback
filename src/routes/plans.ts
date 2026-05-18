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
   const feedbackPending = opts.feedbackPending && !opts.readOnly;

   return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Plan: ${escapeHtml(opts.planId)}</title>
<link href="https://cdn.jsdelivr.net/npm/daisyui@5" rel="stylesheet" />
<link href="https://cdn.jsdelivr.net/npm/daisyui@5/themes.css" rel="stylesheet" />
<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"><\/script>
<script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3.15.11/dist/cdn.min.js"><\/script>
<script type="module">
import * as Moonshine from "https://cdn.jsdelivr.net/npm/@moonshine-ai/moonshine-js@latest/dist/moonshine.min.js";
window.__afMoonshine = Moonshine;
<\/script>
<script>
(function(){
   var saved = localStorage.getItem('af-theme');
   if (saved) { document.documentElement.setAttribute('data-theme', saved); }
   else if (window.matchMedia('(prefers-color-scheme: light)').matches) { document.documentElement.setAttribute('data-theme', 'light'); }
})()
<\/script>
<style>[x-cloak] { display: none !important; }</style>
<style>${overlayCSS}</style>
</head>
<body>

<!-- ── Overlay bar (navbar) ── -->
<div id="af-overlay-bar" class="navbar bg-base-300 fixed top-0 left-0 right-0 z-[99999] min-h-0 h-9 px-3 gap-2 shadow-md font-mono text-xs">
   <span class="text-base-content/60">${escapeHtml(opts.workspaceName)}</span>
   <span class="text-base-content/30">›</span>
   <span class="text-base-content/80">${escapeHtml(opts.planId)}</span>
   ${hasVersions ? `
   <select class="select select-xs select-bordered" onchange="if(this.value==='current')window.location=window.location.pathname;else window.location='?version='+this.value">
      <option value="current"${currentSelected}>Current</option>
      ${versionOptions}
   </select>` : ''}
   ${!opts.readOnly ? `
   <button class="btn btn-xs btn-ghost font-mono" x-data x-on:click="$store.af.toggleStale()" x-text="$store.af.showStale ? 'Hide stale notes' : 'Show stale notes'"></button>` : ''}
   ${opts.readOnly ? '<span class="badge badge-neutral badge-sm">Read-only</span>' : ''}
   ${opts.feedbackMessage ? `<div class="badge badge-info badge-sm max-w-xs truncate">${escapeHtml(opts.feedbackMessage)}</div>` : ''}
   <span x-data x-show="$store.af.submitted" x-cloak class="text-success font-bold">✓ Feedback submitted</span>
</div>

<!-- ── Plan content ── -->
${extractBodyContent(html)}

<!-- ── Annotation popup (fixed-position, viewport-relative) ── -->
<div id="af-popup" x-data x-show="$store.af.popupVisible" x-cloak
   class="card bg-base-200 border border-base-content/20 shadow-xl fixed z-[100000] min-w-72 max-w-sm p-4"
   x-bind:style="'top:' + $store.af.popupTop + ';left:' + $store.af.popupLeft">
   <p class="text-xs text-base-content/50 italic border-l-2 border-base-content/20 pl-2 mb-2 max-h-10 overflow-hidden"
      x-text="$store.af.popupQuote"></p>
   <textarea class="textarea textarea-bordered textarea-sm w-full min-h-16"
      placeholder="Add your comment…"
      x-model="$store.af.popupComment"
      x-ref="popupTextarea"></textarea>
   <div class="flex gap-2 mt-2 items-center">
      ${(!opts.readOnly && opts.sttEnabled) ? `
      <button class="btn btn-sm btn-ghost" x-data
         x-on:click="$store.af.toggleMic($refs.popupTextarea)"
         x-bind:class="$store.af.micActive ? 'text-error animate-pulse' : ''"
         title="Voice comment (mic)">🎤</button>` : ''}
      <span class="flex-1"></span>
      <button class="btn btn-sm btn-error" x-show="$store.af.popupIdx !== null"
         x-on:click="$store.af.deleteFromPopup()">Delete</button>
      <button class="btn btn-sm btn-ghost"
         x-on:click="$store.af.cancelPopup()">Cancel</button>
      <button class="btn btn-sm btn-success"
         x-on:click="$store.af.savePopup()">Save</button>
   </div>
</div>

<!-- ── Sidebar (drawer from right) ── -->
<div id="af-sidebar" x-data x-show="$store.af.sidebarOpen" x-cloak
   x-transition:enter="transition ease-out duration-200"
   x-transition:enter-start="translate-x-full"
   x-transition:enter-end="translate-x-0"
   x-transition:leave="transition ease-in duration-150"
   x-transition:leave-start="translate-x-0"
   x-transition:leave-end="translate-x-full"
   class="fixed top-0 right-0 w-80 h-screen z-[99998] bg-base-200/80 backdrop-blur-xl border-l border-base-content/10 overflow-y-auto pt-10 min-w-60 max-w-xl">
   <div class="flex items-center justify-between px-4 py-3 border-b border-base-content/10">
      <span class="font-semibold text-sm">Comments
         <span class="badge badge-primary badge-sm ml-1" x-text="$store.af.activeAnnotations.length"></span>
      </span>
   </div>
   <template x-for="a in $store.af.orderedAnnotations" :key="$store.af.realIdx(a)">
      <div class="af-sb-card border-b border-base-content/10 px-4 py-3" x-bind:data-idx="$store.af.realIdx(a)">
         <div class="flex items-start justify-between gap-2 mb-1">
            <div x-show="a.quote" class="text-xs text-base-content/50 italic border-l-2 border-base-content/20 pl-2 max-h-9 overflow-hidden flex-1 cursor-pointer hover:text-base-content/70 hover:border-primary"
               x-on:click="$store.af.scrollToHighlight($store.af.realIdx(a))"
               x-text="'&quot;' + a.quote.slice(0, 120) + (a.quote.length > 120 ? '…' : '') + '&quot;'"></div>
            <div x-show="!a.quote" class="text-xs text-primary italic border-l-2 border-primary pl-2">Comment</div>
            ${!opts.readOnly ? `
            <button class="btn btn-xs btn-ghost text-error opacity-60 hover:opacity-100"
               x-on:click="$store.af.deleteAnnotation($store.af.realIdx(a))">✕</button>` : ''}
         </div>
         <textarea class="textarea textarea-bordered textarea-sm w-full min-h-8 resize-none overflow-hidden leading-snug"
            ${opts.readOnly ? 'readonly' : ''}
            x-bind:data-idx="$store.af.realIdx(a)"
            x-text="a.comment"
            x-on:blur="$store.af.updateComment($store.af.realIdx(a), $el.value)"
            x-on:input="$el.style.height = 'auto'; $el.style.height = $el.scrollHeight + 'px'"
            x-init="$nextTick(() => { $el.style.height = 'auto'; $el.style.height = $el.scrollHeight + 'px' })"></textarea>
      </div>
   </template>
</div>

<!-- ── FABs ── -->
<button x-data class="btn btn-circle btn-sm bg-base-300 border-base-content/20 shadow-lg fixed top-10 right-4 z-[99999] text-lg"
   x-on:click="$store.af.sidebarOpen = !$store.af.sidebarOpen"
   x-text="$store.af.sidebarOpen ? '→' : '☰'"
   title="Toggle comments sidebar"></button>

${!opts.readOnly ? `
<button x-data class="btn btn-circle btn-primary shadow-lg fixed bottom-6 right-6 z-[99999] text-2xl font-light"
   x-on:click="$store.af.addGeneralComment()"
   title="Add general comment">+</button>` : ''}

${feedbackPending ? `
<button x-data x-show="!$store.af.submitted" class="btn btn-success shadow-lg fixed bottom-20 right-6 z-[99999]"
   x-on:click="$store.af.submitFeedback()">Submit Feedback</button>` : ''}

${opts.previousHtml !== null ? `
<!-- ── Diff navigation FABs ── -->
<div x-data="afDiff" x-cloak
   x-on:keydown.left.window="if (!['INPUT','TEXTAREA','SELECT'].includes($event.target.tagName)) goToPrev()"
   x-on:keydown.right.window="if (!['INPUT','TEXTAREA','SELECT'].includes($event.target.tagName)) goToNext()">
   <div x-show="clusters.length > 0" class="fixed bottom-6 left-6 z-[99999] flex flex-col items-center gap-1.5">
      <span class="text-xs text-base-content/50" x-text="clusters.length + ' changed'"></span>
      <button class="btn btn-circle btn-sm bg-base-300 border-base-content/20 shadow-lg" x-on:click="goToPrev()" title="Previous change (←)">↑</button>
      <button class="btn btn-circle btn-sm bg-base-300 border-base-content/20 shadow-lg" x-on:click="goToNext()" title="Next change (→)">↓</button>
   </div>
</div>` : ''}

<script>
window.__afPlanId = ${JSON.stringify(opts.planId)};
window.__afContentHash = ${JSON.stringify(opts.hash)};
window.__afReadOnly = ${opts.readOnly};
window.__afSttEnabled = ${opts.sttEnabled};
window.__afSttShortcut = ${JSON.stringify(opts.sttShortcut)};
${opts.previousHtml !== null ? `window.__afPrevHtml = ${JSON.stringify(opts.previousHtml)};` : ''}
<\/script>
<script>${overlayJS}<\/script>
</body>
</html>`;
}

function escapeHtml(str: string): string {
   return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export { router as planRoutes };
