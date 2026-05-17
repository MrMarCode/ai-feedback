import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { contentHash } from '../../src/storage/content-hash.js';

describe('contentHash', () => {
   it('returns a 16-char hex string', () => {
      const hash = contentHash('<h1>Hello</h1>');
      assert.equal(hash.length, 16);
      assert.match(hash, /^[0-9a-f]{16}$/);
   });

   it('returns the same hash for identical content', () => {
      const a = contentHash('<p>test</p>');
      const b = contentHash('<p>test</p>');
      assert.equal(a, b);
   });

   it('returns different hashes for different content', () => {
      const a = contentHash('<p>v1</p>');
      const b = contentHash('<p>v2</p>');
      assert.notEqual(a, b);
   });
});
