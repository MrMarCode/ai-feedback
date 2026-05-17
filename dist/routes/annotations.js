import { Router } from 'express';
import { readAnnotations, saveAnnotations } from '../storage/plan-store.js';
const router = Router();
router.get('/plans/:planId/annotations', async (req, res) => {
    const { planId } = req.params;
    try {
        const annotations = await readAnnotations(planId);
        res.json({ annotations });
    }
    catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        res.status(404).json({ error: message });
    }
});
router.put('/plans/:planId/annotations', async (req, res) => {
    const { planId } = req.params;
    try {
        const incoming = req.body.annotations;
        if (!Array.isArray(incoming)) {
            res.status(400).json({ error: 'annotations must be an array' });
            return;
        }
        await saveAnnotations(planId, incoming);
        res.json({ ok: true, count: incoming.length });
    }
    catch (err) {
        const message = err instanceof Error ? err.message : 'Unknown error';
        res.status(404).json({ error: message });
    }
});
export { router as annotationRoutes };
//# sourceMappingURL=annotations.js.map