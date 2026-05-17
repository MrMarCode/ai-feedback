import { access } from 'node:fs/promises';
import { basename } from 'node:path';
import { Router } from 'express';
import { allPending, getPendingMessage } from '../feedback/pending.js';
import { allWorkspaces } from '../storage/workspace-registry.js';
import { listVersions, getPlanFilePath } from '../storage/plan-store.js';
import { getDashboardConfig } from '../storage/dashboard-config.js';

const router = Router();

interface PlanInfo {
   planId: string;
   versionCount: number;
   pending: boolean;
   message?: string;
   exists: boolean;
   mtime: number;
}

async function fileExists(path: string): Promise<boolean> {
   try {
      await access(path);
      return true;
   } catch {
      return false;
   }
}

router.get('/dashboard', async (_req, res) => {
   const workspaces = await allWorkspaces();
   const pendingIds = allPending();
   const config = await getDashboardConfig();

   const hiddenSet = new Set(config.hiddenWorkspaces || []);
   const byWorkspace: Record<string, PlanInfo[]> = {};

   for (const [planId, wsPath] of Object.entries(workspaces)) {
      if (hiddenSet.has(wsPath)) continue;
      if (!byWorkspace[wsPath]) byWorkspace[wsPath] = [];

      let exists = false;
      let mtime = 0;
      try {
         const filePath = await getPlanFilePath(planId);
         exists = await fileExists(filePath);
         if (exists) {
            const { stat } = await import('node:fs/promises');
            const info = await stat(filePath);
            mtime = info.mtimeMs;
         }
      } catch {}

      const versions = await listVersions(planId);
      const pending = pendingIds.includes(planId);
      const message = getPendingMessage(planId);

      byWorkspace[wsPath].push({
         planId,
         versionCount: versions.length,
         pending,
         message,
         exists,
         mtime,
      });
   }

   for (const plans of Object.values(byWorkspace)) {
      plans.sort((a, b) => b.mtime - a.mtime);
   }

   const workspacePaths = Object.keys(byWorkspace).sort();

   const workspaceCards = workspacePaths.map(wsPath => {
      const displayName = config.displayNames[wsPath] || basename(wsPath);
      const plans = byWorkspace[wsPath]!;

      const planRows = plans.map(p => {
         const statusBadge = p.pending
            ? '<span class="badge badge-warning badge-sm">Awaiting feedback</span>'
            : '<span class="badge badge-success badge-sm badge-outline">Idle</span>';
         const missingBadge = !p.exists
            ? ' <span class="badge badge-error badge-sm">File missing</span>'
            : '';
         const messageHtml = (p.pending && p.message)
            ? `<div class="text-xs text-base-content/50 italic ml-11 pb-1">${escapeHtml(p.message)}</div>`
            : '';
         const linkClass = p.exists
            ? 'link link-primary no-underline hover:underline'
            : 'link text-base-content/40 line-through';

         return `<div class="flex items-center gap-3 px-4 py-1.5 pl-11 text-sm hover:bg-base-content/5">
            <a href="/plans/${escapeHtml(p.planId)}" class="${linkClass}">${escapeHtml(p.planId)}</a>
            <span class="text-xs text-base-content/50 flex items-center gap-1.5">v${p.versionCount} ${statusBadge}${missingBadge}</span>
         </div>${messageHtml}`;
      }).join('');

      const encodedPath = encodeURIComponent(wsPath);

      return `<div class="card bg-base-200 border border-base-content/10 mb-3 overflow-hidden">
         <div class="flex items-center gap-3 px-4 py-3 border-b border-base-content/10">
            <span class="text-lg shrink-0">📁</span>
            <div class="flex-1 min-w-0">
               <span class="font-semibold text-sm block" id="ws-name-${encodedPath}">${escapeHtml(displayName)}</span>
               <span class="text-xs text-base-content/40 font-mono block truncate">${escapeHtml(wsPath)}</span>
            </div>
            <div class="flex gap-1 shrink-0">
               <button class="btn btn-xs btn-ghost" title="Edit project label" onclick="editWsName('${escapeHtml(encodedPath)}')">✏️</button>
               <button class="btn btn-xs btn-ghost text-error" title="Remove listing" onclick="removeWs('${escapeHtml(encodedPath)}')">✕</button>
            </div>
         </div>
         <div class="py-1">${planRows || '<div class="text-sm text-base-content/40 px-4 py-2 pl-11">No plans in this workspace.</div>'}</div>
      </div>`;
   }).join('');

   const html = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>ai-feedback dashboard</title>
<link href="https://cdn.jsdelivr.net/npm/daisyui@5" rel="stylesheet" />
<link href="https://cdn.jsdelivr.net/npm/daisyui@5/themes.css" rel="stylesheet" />
<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"><\/script>
<script defer src="https://cdn.jsdelivr.net/npm/alpinejs@3.15.11/dist/cdn.min.js"><\/script>
<script>
(function(){
   var saved = localStorage.getItem('af-theme');
   if (saved) { document.documentElement.setAttribute('data-theme', saved); }
   else if (window.matchMedia('(prefers-color-scheme: light)').matches) { document.documentElement.setAttribute('data-theme', 'light'); }
})()
<\/script>
</head>
<body class="bg-base-100 text-base-content p-6 max-w-3xl mx-auto">

<div class="flex items-center justify-between mb-5">
   <h1 class="text-xl font-semibold flex items-center gap-2">
      <span class="w-2 h-2 rounded-full bg-success"></span> ai-feedback
   </h1>
   <button x-data x-on:click="$dispatch('open-settings')" class="btn btn-circle btn-sm btn-ghost text-lg" title="Settings">⚙</button>
</div>

${workspacePaths.length === 0
   ? '<div class="text-center py-16 text-base-content/40">No workspaces registered yet.<br>Use <code class="kbd kbd-sm">create_plan</code> to get started.</div>'
   : workspaceCards}

<!-- ── Settings modal ── -->
<div x-data="{ open: false, prefs: ${JSON.stringify(escapeHtml(config.planPreferences))}, count: ${config.planPreferences.length} }"
   x-on:open-settings.window="open = true; prefs = $refs.prefArea ? $refs.prefArea.value : prefs" x-cloak>
   <div x-show="open" class="fixed inset-0 bg-black/60 z-[10000] flex items-center justify-center" x-on:click.self="open = false"
      x-transition:enter="transition ease-out duration-150" x-transition:enter-start="opacity-0" x-transition:enter-end="opacity-100"
      x-transition:leave="transition ease-in duration-100" x-transition:leave-start="opacity-100" x-transition:leave-end="opacity-0">
      <div class="card bg-base-200 border border-base-content/10 p-6 w-[480px] max-w-[90vw] shadow-2xl">
         <h2 class="text-base font-semibold mb-4">⚙ Settings</h2>
         <label class="label text-xs text-base-content/50 mb-1">Plan Preferences (included in init_plan response, max 500 chars)</label>
         <textarea x-ref="prefArea" class="textarea textarea-bordered w-full min-h-20 text-sm"
            maxlength="500" x-model="prefs"
            x-on:input="count = prefs.length"
            placeholder="e.g. Use dark theme with purple accents. Keep plans concise. Include architecture diagrams..."></textarea>
         <div class="text-xs text-base-content/40 text-right mt-1"><span x-text="count"></span>/500</div>
         <div class="flex gap-2 mt-4 justify-end">
            <button class="btn btn-sm btn-ghost" x-on:click="open = false">Cancel</button>
            <button class="btn btn-sm btn-primary" x-on:click="fetch('/api/plan-preferences', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ preferences: prefs }) }).then(() => open = false)">Save</button>
         </div>
      </div>
   </div>
</div>

<script>
function editWsName(encodedPath) {
   var nameEl = document.getElementById('ws-name-' + encodedPath);
   var current = nameEl.textContent;
   var newName = prompt('Project label:', current);
   if (newName && newName !== current) {
      fetch('/api/workspaces/' + encodedPath + '/name', {
         method: 'PUT',
         headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ name: newName }),
      }).then(function() { location.reload(); });
   }
}
function removeWs(encodedPath) {
   if (confirm('Hide this workspace from the dashboard? (no files are deleted)')) {
      fetch('/api/workspaces/' + encodedPath, { method: 'DELETE' })
         .then(function() { location.reload(); });
   }
}
<\/script>
</body>
</html>`;

   res.type('html').send(html);
});

router.get('/', (_req, res) => {
   res.redirect('/dashboard');
});

function escapeHtml(str: string): string {
   return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export { router as dashboardRoutes };
