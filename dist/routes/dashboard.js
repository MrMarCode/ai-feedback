import { access } from 'node:fs/promises';
import { basename } from 'node:path';
import { Router } from 'express';
import { allPending, getPendingMessage } from '../feedback/pending.js';
import { allWorkspaces } from '../storage/workspace-registry.js';
import { listVersions, getPlanFilePath } from '../storage/plan-store.js';
import { getDashboardConfig } from '../storage/dashboard-config.js';
const router = Router();
async function fileExists(path) {
    try {
        await access(path);
        return true;
    }
    catch {
        return false;
    }
}
router.get('/dashboard', async (_req, res) => {
    const workspaces = await allWorkspaces();
    const pendingIds = allPending();
    const config = await getDashboardConfig();
    const hiddenSet = new Set(config.hiddenWorkspaces || []);
    const byWorkspace = {};
    for (const [planId, wsPath] of Object.entries(workspaces)) {
        if (hiddenSet.has(wsPath))
            continue;
        if (!byWorkspace[wsPath])
            byWorkspace[wsPath] = [];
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
        }
        catch { }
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
        const plans = byWorkspace[wsPath];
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
<style>[x-cloak] { display: none !important; }</style>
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

<script>
window.__afDashConfig = ${JSON.stringify({
        prefs: config.planPreferences,
        sttEnabled: config.sttEnabled,
        sttShortcut: config.sttShortcut,
    })};
<\/script>

<!-- ── Settings modal ── -->
<dialog id="settings-modal" class="modal"
   x-data="afSettings" x-on:open-settings.window="$el.showModal()"
   x-on:keydown.window="recordShortcut($event)">
   <div class="modal-box max-w-lg">
      <h2 class="text-base font-semibold mb-4">⚙ Settings</h2>

      <div class="collapse collapse-arrow bg-base-200 mb-2">
         <input type="checkbox" checked />
         <div class="collapse-title font-medium text-sm">Plan Preferences</div>
         <div class="collapse-content">
            <p class="text-xs text-base-content/50 mb-2">Included in <code class="kbd kbd-xs">init_plan</code> response (max 5000 chars)</p>
            <textarea class="textarea textarea-bordered w-full min-h-20 text-sm"
               maxlength="5000" x-model="prefs"
               x-on:input="count = prefs.length"
               x-on:blur="savePrefs()"
               placeholder="e.g. Use dark theme. Keep plans concise. Include diagrams..."></textarea>
            <div class="text-xs text-base-content/40 text-right mt-1"><span x-text="count"></span>/5000</div>
         </div>
      </div>

      <div class="collapse collapse-arrow bg-base-200 mb-2">
         <input type="checkbox" checked />
         <div class="collapse-title font-medium text-sm">Speech-to-Text</div>
         <div class="collapse-content">
            <div class="flex items-center justify-between mb-3">
               <span class="text-sm">Enable mic button</span>
               <input type="checkbox" class="toggle toggle-sm toggle-primary"
                  x-model="sttEnabled" x-on:change="saveAudio()" />
            </div>
            <div class="flex items-center justify-between">
               <span class="text-sm">Shortcut</span>
               <div class="flex items-center gap-2">
                  <kbd class="kbd kbd-sm" x-text="sttShortcut.replace(/Key/g, '').replace(/\\+/g, ' + ')"></kbd>
                  <button class="btn btn-xs" x-on:click="recording = !recording"
                     x-bind:class="recording ? 'btn-warning animate-pulse' : 'btn-ghost'"
                     x-text="recording ? 'Press shortcut...' : 'Change'"></button>
               </div>
            </div>
         </div>
      </div>

      <div class="modal-action">
         <button class="btn btn-sm btn-ghost" x-on:click="$el.closest('dialog').close()">Close</button>
      </div>
   </div>
   <form method="dialog" class="modal-backdrop"><button>close</button></form>
</dialog>

<script>
document.addEventListener('alpine:init', function() {
   Alpine.data('afSettings', function() {
      var cfg = window.__afDashConfig || {};
      return {
         prefs: cfg.prefs || '',
         count: (cfg.prefs || '').length,
         sttEnabled: cfg.sttEnabled !== false,
         sttShortcut: cfg.sttShortcut || 'Alt+KeyA',
         recording: false,
         savePrefs: function() {
            fetch('/api/plan-preferences', {
               method: 'PUT',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify({ preferences: this.prefs }),
            });
         },
         saveAudio: function() {
            fetch('/api/audio-settings', {
               method: 'PUT',
               headers: { 'Content-Type': 'application/json' },
               body: JSON.stringify({ sttEnabled: this.sttEnabled, sttShortcut: this.sttShortcut }),
            });
         },
         recordShortcut: function(e) {
            if (!this.recording) return;
            e.preventDefault();
            var parts = [];
            if (e.ctrlKey) parts.push('Ctrl');
            if (e.altKey) parts.push('Alt');
            if (e.shiftKey) parts.push('Shift');
            if (e.metaKey) parts.push('Meta');
            if (['Control','Alt','Shift','Meta'].indexOf(e.key) === -1) parts.push(e.code);
            if (parts.length > 1) {
               this.sttShortcut = parts.join('+');
               this.recording = false;
               this.saveAudio();
            }
         },
      };
   });
});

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
function escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
export { router as dashboardRoutes };
//# sourceMappingURL=dashboard.js.map