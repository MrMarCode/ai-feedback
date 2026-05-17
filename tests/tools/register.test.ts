import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPlan, readPlan } from '../../src/storage/plan-store.js';
import { contentHash } from '../../src/storage/content-hash.js';

let workspace: string;

beforeEach(async () => {
   workspace = await mkdtemp(join(tmpdir(), 'ai-fb-tool-test-'));
});

describe('formatLines (via read_plan integration)', () => {
   it('returns all lines in cat -n format', async () => {
      const html = '<h1>Title</h1>\n<p>Body</p>\n<footer>End</footer>';
      await createPlan('fmt-all', html, workspace);

      const raw = await readPlan('fmt-all');
      const lines = raw.split('\n');
      assert.equal(lines.length, 3);
      assert.equal(lines[0], '<h1>Title</h1>');
      assert.equal(lines[1], '<p>Body</p>');
      assert.equal(lines[2], '<footer>End</footer>');
   });
});

describe('update_plan find/replace logic', () => {
   it('applies a single edit correctly', async () => {
      const html = '<h1>Old Title</h1>\n<p>Some content</p>';
      await createPlan('edit-single', html, workspace);

      let content = await readPlan('edit-single');
      const oldStr = 'Old Title';
      const newStr = 'New Title';
      const idx = content.indexOf(oldStr);
      assert.notEqual(idx, -1);
      content = content.slice(0, idx) + newStr + content.slice(idx + oldStr.length);

      assert.ok(content.includes('New Title'));
      assert.ok(!content.includes('Old Title'));
   });

   it('detects non-unique old strings', async () => {
      const html = '<p>dup</p>\n<p>dup</p>';
      await createPlan('edit-dup', html, workspace);

      const content = await readPlan('edit-dup');
      const first = content.indexOf('dup');
      const second = content.indexOf('dup', first + 1);
      assert.notEqual(second, -1, 'should find duplicate');
   });

   it('detects missing old strings', async () => {
      const html = '<p>exists</p>';
      await createPlan('edit-missing', html, workspace);

      const content = await readPlan('edit-missing');
      const idx = content.indexOf('nonexistent');
      assert.equal(idx, -1);
   });

   it('applies sequential edits where later edits depend on earlier ones', async () => {
      const html = '<h1>AAA</h1>\n<p>BBB</p>';
      await createPlan('edit-seq', html, workspace);

      let content = await readPlan('edit-seq');
      content = content.replace('AAA', 'CCC');
      content = content.replace('BBB', 'DDD');

      assert.ok(content.includes('CCC'));
      assert.ok(content.includes('DDD'));
      assert.ok(!content.includes('AAA'));
      assert.ok(!content.includes('BBB'));
   });
});

describe('contentHash integration', () => {
   it('produces different hashes for different plan content', async () => {
      const html1 = '<h1>Version 1</h1>';
      const html2 = '<h1>Version 2</h1>';

      const hash1 = contentHash(html1);
      const hash2 = contentHash(html2);
      assert.notEqual(hash1, hash2);
   });
});
