import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPlan, readPlan, writePlan, backupCurrentVersion, listVersions, readAnnotations, saveAnnotations } from '../../src/storage/plan-store.js';
import type { Annotation } from '../../src/storage/plan-store.js';

let workspace: string;

beforeEach(async () => {
   workspace = await mkdtemp(join(tmpdir(), 'ai-fb-test-'));
});

describe('createPlan', () => {
   it('writes HTML to disk and returns metadata', async () => {
      const html = '<h1>Test Plan</h1>';
      const meta = await createPlan('test-plan', html, workspace);

      assert.equal(meta.planId, 'test-plan');
      assert.ok(meta.filePath.endsWith('test-plan.html'));
      assert.equal(meta.version, 1);
      assert.equal(meta.hash.length, 16);

      const onDisk = await readFile(meta.filePath, 'utf-8');
      assert.equal(onDisk, html);
   });
});

describe('readPlan', () => {
   it('reads back the HTML that was written', async () => {
      const html = '<p>content here</p>';
      await createPlan('read-test', html, workspace);
      const result = await readPlan('read-test');
      assert.equal(result, html);
   });

   it('throws for unknown planId', async () => {
      await assert.rejects(
         () => readPlan('nonexistent'),
         { message: /Unknown planId/ },
      );
   });
});

describe('backupCurrentVersion + listVersions', () => {
   it('creates a versioned backup file', async () => {
      const html = '<h1>v1</h1>';
      await createPlan('versioned', html, workspace);

      const version = await backupCurrentVersion('versioned');
      assert.equal(version, 1);

      const versions = await listVersions('versioned');
      assert.equal(versions.length, 1);
      assert.equal(versions[0]!.version, 1);
   });

   it('increments version numbers on multiple backups', async () => {
      await createPlan('multi-ver', '<h1>v1</h1>', workspace);
      await backupCurrentVersion('multi-ver');
      await writePlan('multi-ver', '<h1>v2</h1>');
      await backupCurrentVersion('multi-ver');

      const versions = await listVersions('multi-ver');
      assert.equal(versions.length, 2);
      assert.equal(versions[0]!.version, 1);
      assert.equal(versions[1]!.version, 2);
   });
});

describe('annotations', () => {
   it('returns empty array when no annotations exist', async () => {
      await createPlan('no-annot', '<p>hi</p>', workspace);
      const result = await readAnnotations('no-annot');
      assert.deepEqual(result, []);
   });

   it('round-trips annotations through save and read', async () => {
      await createPlan('annot-test', '<p>hi</p>', workspace);
      const annotations: Annotation[] = [{
         quote: 'hi',
         comment: 'needs work',
         xpath: '/html/body/p',
         contentHash: 'abc123',
         createdAt: '2026-01-01T00:00:00Z',
      }];

      await saveAnnotations('annot-test', annotations);
      const result = await readAnnotations('annot-test');
      assert.deepEqual(result, annotations);
   });
});
