import { Router } from 'express';
import { submitFeedback } from '../feedback/pending.js';
import type { FeedbackPayload } from '../feedback/pending.js';

const router = Router();

router.post('/plans/:planId/feedback', (req, res) => {
   const { planId } = req.params;
   const payload: FeedbackPayload = {
      annotations: req.body.annotations ?? [],
      inputValues: req.body.inputValues ?? {},
      submittedAt: req.body.submittedAt ?? new Date().toISOString(),
   };

   const resolved = submitFeedback(planId, payload);

   if (resolved) {
      res.json({ ok: true });
   } else {
      res.status(404).json({ error: `No pending feedback request for plan "${planId}"` });
   }
});

export { router as feedbackRoutes };
