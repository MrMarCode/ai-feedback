import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { contentHash } from './content-hash.js';
import { registerWorkspace, lookupWorkspace } from './workspace-registry.js';

const AI_FEEDBACK_DIR = process.env.AI_FEEDBACK_DIR ?? '.ai-feedback';

export interface PlanMeta {
   planId: string;
   filePath: string;
   version: number;
   hash: string;
}

export interface AnnotationAnchor {
   xpath: string;
   startOffset: number;
   endOffset: number;
}

export interface Annotation {
   quote: string;
   comment: string;
   xpath?: string;
   anchors?: AnnotationAnchor[];
   contentHash: string;
   createdAt: string;
}

function plansDir(workspacePath: string): string {
   return join(workspacePath, AI_FEEDBACK_DIR, 'plans');
}

function planPath(workspacePath: string, planId: string): string {
   return join(plansDir(workspacePath), `${planId}.html`);
}

function versionPath(workspacePath: string, planId: string, version: number): string {
   return join(plansDir(workspacePath), `${planId}.v${version}.html`);
}

function annotationsPath(workspacePath: string, planId: string): string {
   return join(plansDir(workspacePath), `${planId}.annotations.json`);
}

async function resolveWorkspace(planId: string): Promise<string> {
   const ws = await lookupWorkspace(planId);
   if (!ws) {
      throw new Error(`Unknown planId "${planId}". No workspace registered.`);
   }
   return ws;
}

function ensureStandaloneDocument(html: string): string {
   if (/<html[\s>]/i.test(html)) return html;
   return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body>
${html}
</body>
</html>`;
}

export async function createPlan(planId: string, html: string, workspacePath: string): Promise<PlanMeta> {
   const dir = plansDir(workspacePath);
   await mkdir(dir, { recursive: true });
   await registerWorkspace(planId, workspacePath);

   const stored = ensureStandaloneDocument(html);
   const filePath = planPath(workspacePath, planId);
   await writeFile(filePath, stored, 'utf-8');

   return {
      planId,
      filePath,
      version: 1,
      hash: contentHash(html),
   };
}

export async function readPlan(planId: string): Promise<string> {
   const ws = await resolveWorkspace(planId);
   const filePath = planPath(ws, planId);
   return readFile(filePath, 'utf-8');
}

export async function readAnnotations(planId: string): Promise<Annotation[]> {
   const ws = await resolveWorkspace(planId);
   const path = annotationsPath(ws, planId);

   try {
      const raw = await readFile(path, 'utf-8');
      return JSON.parse(raw) as Annotation[];
   } catch {
      return [];
   }
}

export async function saveAnnotations(planId: string, annotations: Annotation[]): Promise<void> {
   const ws = await resolveWorkspace(planId);
   const path = annotationsPath(ws, planId);
   await writeFile(path, JSON.stringify(annotations, null, 3) + '\n', 'utf-8');
}

export async function listVersions(planId: string): Promise<{ version: number; modifiedAt: string }[]> {
   const ws = await resolveWorkspace(planId);
   const dir = plansDir(ws);
   const prefix = `${planId}.v`;

   let entries: string[];
   try {
      entries = await readdir(dir);
   } catch {
      return [];
   }

   const versions: { version: number; modifiedAt: string }[] = [];

   for (const entry of entries) {
      if (entry.startsWith(prefix) && entry.endsWith('.html')) {
         const vNum = parseInt(entry.slice(prefix.length, -5), 10);
         if (!isNaN(vNum)) {
            const info = await stat(join(dir, entry));
            versions.push({ version: vNum, modifiedAt: info.mtime.toISOString() });
         }
      }
   }

   return versions.sort((a, b) => a.version - b.version);
}

export async function backupCurrentVersion(planId: string): Promise<number> {
   const ws = await resolveWorkspace(planId);
   const existing = await listVersions(planId);
   const nextVersion = existing.length > 0
      ? existing[existing.length - 1]!.version + 1
      : 1;

   const currentPath = planPath(ws, planId);
   const currentHtml = await readFile(currentPath, 'utf-8');
   const backupPath = versionPath(ws, planId, nextVersion);
   await writeFile(backupPath, currentHtml, 'utf-8');

   return nextVersion;
}

export async function writePlan(planId: string, html: string): Promise<PlanMeta> {
   const ws = await resolveWorkspace(planId);
   const filePath = planPath(ws, planId);
   await writeFile(filePath, html, 'utf-8');

   const versions = await listVersions(planId);
   const version = versions.length > 0
      ? versions[versions.length - 1]!.version + 1
      : 1;

   return {
      planId,
      filePath,
      version,
      hash: contentHash(html),
   };
}

export async function getPlanFilePath(planId: string): Promise<string> {
   const ws = await resolveWorkspace(planId);
   return planPath(ws, planId);
}
