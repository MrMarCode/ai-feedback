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

   const byWorkspace: Record<string, PlanInfo[]> = {};

   for (const [planId, wsPath] of Object.entries(workspaces)) {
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
            ? '<span class="badge pending">Awaiting feedback</span>'
            : '<span class="badge idle">Idle</span>';
         const missingBadge = !p.exists
            ? ' <span class="badge missing">File missing</span>'
            : '';
         const messageHtml = (p.pending && p.message)
            ? `<div class="plan-message">${escapeHtml(p.message)}</div>`
            : '';
         const linkClass = p.exists ? '' : ' class="plan-missing"';

         return `<div class="plan-row">
            <a href="/plans/${escapeHtml(p.planId)}"${linkClass}>${escapeHtml(p.planId)}</a>
            <span class="plan-meta">v${p.versionCount} ${statusBadge}${missingBadge}</span>
            ${messageHtml}
         </div>`;
      }).join('');

      const encodedPath = encodeURIComponent(wsPath);

      return `<div class="ws-card">
         <div class="ws-header">
            <span class="ws-icon">📁</span>
            <div class="ws-title-group">
               <span class="ws-name" id="ws-name-${encodedPath}">${escapeHtml(displayName)}</span>
               <span class="ws-path">${escapeHtml(wsPath)}</span>
            </div>
            <div class="ws-actions">
               <button class="ws-btn" title="Edit project label" onclick="editWsName('${escapeHtml(encodedPath)}')">✏️</button>
               <button class="ws-btn ws-remove" title="Remove listing" onclick="removeWs('${escapeHtml(encodedPath)}')">×</button>
            </div>
         </div>
         <div class="plan-list">${planRows || '<div class="plan-empty">No plans in this workspace.</div>'}</div>
      </div>`;
   }).join('');

   const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>ai-feedback dashboard</title>
<style>
:root { --bg:#0d1117; --card:#161b22; --border:#30363d; --text:#c9d1d9; --muted:#8b949e; --green:#3fb950; --yellow:#d29922; --blue:#58a6ff; --accent:#6c5ce7; --red:#f85149; }
* { margin:0; padding:0; box-sizing:border-box; }
body { background:var(--bg); color:var(--text); font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; padding:24px; max-width:800px; margin:0 auto; }
h1 { font-size:20px; font-weight:600; margin-bottom:20px; display:flex; align-items:center; gap:8px; }
h1 .dot { width:8px; height:8px; border-radius:50%; background:var(--green); }
.ws-card { background:var(--card); border:1px solid var(--border); border-radius:8px; margin-bottom:12px; overflow:hidden; }
.ws-header { display:flex; align-items:center; gap:10px; padding:12px 16px; border-bottom:1px solid var(--border); }
.ws-icon { font-size:18px; flex-shrink:0; }
.ws-title-group { flex:1; min-width:0; }
.ws-name { font-size:15px; font-weight:600; display:block; }
.ws-path { font-size:11px; color:var(--muted); font-family:monospace; display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ws-actions { display:flex; gap:4px; flex-shrink:0; }
.ws-btn { background:none; border:none; cursor:pointer; font-size:14px; padding:4px 6px; border-radius:4px; color:var(--muted); }
.ws-btn:hover { background:rgba(255,255,255,0.05); color:var(--text); }
.ws-remove { font-size:18px; font-weight:bold; }
.ws-remove:hover { color:var(--red); }
.plan-list { padding:4px 0; }
.plan-row { display:flex; align-items:center; gap:10px; padding:6px 16px 6px 44px; font-size:14px; }
.plan-row:hover { background:rgba(255,255,255,0.02); }
.plan-row a { color:var(--blue); text-decoration:none; flex-shrink:0; }
.plan-row a:hover { text-decoration:underline; }
.plan-row a.plan-missing { color:var(--muted); text-decoration:line-through; }
.plan-meta { font-size:12px; color:var(--muted); display:flex; align-items:center; gap:6px; }
.plan-message { font-size:11px; color:var(--muted); font-style:italic; margin-left:44px; padding-bottom:4px; }
.plan-empty { font-size:13px; color:var(--muted); padding:8px 16px 8px 44px; }
.badge { padding:2px 8px; border-radius:12px; font-size:11px; font-weight:500; }
.badge.pending { background:rgba(210,153,34,0.15); color:var(--yellow); }
.badge.idle { background:rgba(63,185,80,0.1); color:var(--green); }
.badge.missing { background:rgba(248,81,73,0.1); color:var(--red); }
.empty { text-align:center; padding:60px 20px; color:var(--muted); }
.refresh-note { font-size:11px; color:var(--muted); margin-top:16px; text-align:center; }
.settings-fab { position:fixed; top:24px; right:24px; width:40px; height:40px; border-radius:50%; border:none; background:#2a2a3e; color:#ccc; font-size:18px; cursor:pointer; box-shadow:0 2px 8px rgba(0,0,0,0.4); display:flex; align-items:center; justify-content:center; }
.settings-fab:hover { background:#3a3a5e; }
.modal-bg { position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.6); z-index:10000; display:none; align-items:center; justify-content:center; }
.modal-bg.open { display:flex; }
.modal { background:var(--card); border:1px solid var(--border); border-radius:10px; padding:24px; width:480px; max-width:90vw; }
.modal h2 { font-size:16px; margin-bottom:16px; }
.modal label { font-size:13px; color:var(--muted); display:block; margin-bottom:4px; }
.modal textarea { width:100%; min-height:80px; background:var(--bg); color:var(--text); border:1px solid var(--border); border-radius:6px; padding:8px; font-size:13px; font-family:sans-serif; resize:vertical; box-sizing:border-box; }
.modal .char-count { font-size:11px; color:var(--muted); text-align:right; margin-top:4px; }
.modal-actions { display:flex; gap:8px; margin-top:16px; justify-content:flex-end; }
.modal-actions button { padding:6px 16px; border-radius:6px; border:none; cursor:pointer; font-size:13px; }
.modal .btn-save { background:var(--accent); color:white; }
.modal .btn-cancel { background:var(--border); color:var(--text); }
</style>
</head>
<body>
<h1><span class="dot"></span> ai-feedback</h1>
<button class="settings-fab" onclick="openSettings()" title="Settings">⚙</button>
${workspacePaths.length === 0
   ? '<div class="empty">No workspaces registered yet.<br>Use <code>create_plan</code> to get started.</div>'
   : workspaceCards}
<p class="refresh-note">Auto-refreshes every 5s</p>

<div class="modal-bg" id="settings-modal">
   <div class="modal">
      <h2>⚙ Settings</h2>
      <label for="pref-input">Plan Preferences (included in init_plan response, max 500 chars)</label>
      <textarea id="pref-input" maxlength="500" placeholder="e.g. Use dark theme with purple accents. Keep plans concise. Include architecture diagrams...">${escapeHtml(config.planPreferences)}</textarea>
      <div class="char-count"><span id="pref-count">${config.planPreferences.length}</span>/500</div>
      <div class="modal-actions">
         <button class="btn-cancel" onclick="closeSettings()">Cancel</button>
         <button class="btn-save" onclick="savePreferences()">Save</button>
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
   if (confirm('Remove this workspace from the dashboard? (No files will be deleted)')) {
      fetch('/api/workspaces/' + encodedPath, { method: 'DELETE' })
         .then(function() { location.reload(); });
   }
}
function openSettings() {
   document.getElementById('settings-modal').classList.add('open');
}
function closeSettings() {
   document.getElementById('settings-modal').classList.remove('open');
}
var prefInput = document.getElementById('pref-input');
var prefCount = document.getElementById('pref-count');
prefInput.addEventListener('input', function() {
   prefCount.textContent = prefInput.value.length;
});
function savePreferences() {
   fetch('/api/plan-preferences', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preferences: prefInput.value }),
   }).then(function() { closeSettings(); });
}
setTimeout(function() { location.reload(); }, 5000);
</script>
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
