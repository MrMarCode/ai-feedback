import { Router } from 'express';
import { removeWorkspacePath } from '../storage/workspace-registry.js';
import {
   getDashboardConfig,
   setDisplayName,
   removeDisplayName,
   setPlanPreferences,
} from '../storage/dashboard-config.js';

const router = Router();

router.get('/api/dashboard-config', async (_req, res) => {
   const config = await getDashboardConfig();
   res.json(config);
});

router.put('/api/workspaces/:encodedPath/name', async (req, res) => {
   const workspacePath = decodeURIComponent(req.params.encodedPath);
   const { name } = req.body as { name: string };

   if (!name || typeof name !== 'string') {
      res.status(400).json({ error: 'name is required' });
      return;
   }

   await setDisplayName(workspacePath, name.slice(0, 100));
   res.json({ ok: true });
});

router.delete('/api/workspaces/:encodedPath', async (req, res) => {
   const workspacePath = decodeURIComponent(req.params.encodedPath);
   await removeWorkspacePath(workspacePath);
   await removeDisplayName(workspacePath);
   res.json({ ok: true });
});

router.put('/api/plan-preferences', async (req, res) => {
   const { preferences } = req.body as { preferences: string };

   if (typeof preferences !== 'string') {
      res.status(400).json({ error: 'preferences must be a string' });
      return;
   }

   await setPlanPreferences(preferences);
   res.json({ ok: true, length: Math.min(preferences.length, 500) });
});

export { router as apiRoutes };
