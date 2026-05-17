import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const REGISTRY_DIR = join(homedir(), '.ai-feedback');
const REGISTRY_PATH = join(REGISTRY_DIR, 'workspaces.json');

type Registry = Record<string, string>;

let cache: Registry | null = null;

async function load(): Promise<Registry> {
   if (cache) {
      return cache;
   }

   try {
      const raw = await readFile(REGISTRY_PATH, 'utf-8');
      cache = JSON.parse(raw) as Registry;
   } catch {
      cache = {};
   }

   return cache;
}

async function persist(registry: Registry): Promise<void> {
   await mkdir(REGISTRY_DIR, { recursive: true });
   await writeFile(REGISTRY_PATH, JSON.stringify(registry, null, 3) + '\n');
}

export async function registerWorkspace(planId: string, workspacePath: string): Promise<void> {
   const registry = await load();
   registry[planId] = workspacePath;
   cache = registry;
   await persist(registry);
}

export async function lookupWorkspace(planId: string): Promise<string | undefined> {
   const registry = await load();
   return registry[planId];
}

export async function removeWorkspace(planId: string): Promise<void> {
   const registry = await load();
   delete registry[planId];
   cache = registry;
   await persist(registry);
}

export async function removeWorkspacePath(workspacePath: string): Promise<void> {
   const registry = await load();
   const toRemove = Object.keys(registry).filter(id => registry[id] === workspacePath);
   for (const id of toRemove) {
      delete registry[id];
   }
   cache = registry;
   await persist(registry);
}

export async function addWorkspacePath(workspacePath: string): Promise<void> {
   const registry = await load();
   cache = registry;
   await persist(registry);
}

export async function allWorkspaces(): Promise<Registry> {
   return load();
}
