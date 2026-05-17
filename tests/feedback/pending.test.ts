import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { waitForFeedback, submitFeedback, isPending, allPending } from '../../src/feedback/pending.js';

describe('feedback pending registry', () => {
   it('isPending returns false for unknown planId', () => {
      assert.equal(isPending('nope'), false);
   });

   it('waitForFeedback makes planId pending, submitFeedback resolves it', async () => {
      const promise = waitForFeedback('test-plan', 'Please review');
      assert.equal(isPending('test-plan'), true);
      assert.deepEqual(allPending(), ['test-plan']);

      const payload = {
         annotations: [{ quote: 'hi', comment: 'fix', xpath: '/p' }],
         inputValues: { slider: 50 },
         submittedAt: '2026-01-01T00:00:00Z',
      };

      const resolved = submitFeedback('test-plan', payload);
      assert.equal(resolved, true);
      assert.equal(isPending('test-plan'), false);

      const result = await promise;
      assert.deepEqual(result, payload);
   });

   it('submitFeedback returns false for non-pending planId', () => {
      const result = submitFeedback('ghost', {
         annotations: [],
         inputValues: {},
         submittedAt: '2026-01-01T00:00:00Z',
      });
      assert.equal(result, false);
   });
});
