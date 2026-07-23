import { Router } from 'express';
import {
   getDashboardConfig,
   setDisplayName,
   removeDisplayName,
   setPlanPreferences,
   setAudioSettings,
   hideWorkspace,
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
   await hideWorkspace(workspacePath);
   res.json({ ok: true });
});

router.put('/api/plan-preferences', async (req, res) => {
   const { preferences } = req.body as { preferences: string };

   if (typeof preferences !== 'string') {
      res.status(400).json({ error: 'preferences must be a string' });
      return;
   }

   await setPlanPreferences(preferences);
   res.json({ ok: true, length: Math.min(preferences.length, 5000) });
});

router.put('/api/audio-settings', async (req, res) => {
   const { sttEnabled, sttShortcut } = req.body as { sttEnabled: boolean; sttShortcut: string };

   if (typeof sttEnabled !== 'boolean' || typeof sttShortcut !== 'string') {
      res.status(400).json({ error: 'sttEnabled (boolean) and sttShortcut (string) are required' });
      return;
   }

   await setAudioSettings(sttEnabled, sttShortcut.slice(0, 50));
   res.json({ ok: true });
});

export { router as apiRoutes };
