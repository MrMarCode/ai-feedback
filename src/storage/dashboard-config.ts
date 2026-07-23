import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';

const CONFIG_DIR = join(homedir(), '.ai-feedback');
const CONFIG_PATH = join(CONFIG_DIR, 'dashboard-config.json');

interface DashboardConfig {
   displayNames: Record<string, string>;
   planPreferences: string;
   hiddenWorkspaces: string[];
   sttEnabled: boolean;
   sttShortcut: string;
}

const DEFAULT_CONFIG: DashboardConfig = {
   displayNames: {},
   planPreferences: '',
   hiddenWorkspaces: [],
   sttEnabled: true,
   sttShortcut: 'Alt+KeyA',
};

let cache: DashboardConfig | null = null;

async function load(): Promise<DashboardConfig> {
   if (cache) return cache;

   try {
      const raw = await readFile(CONFIG_PATH, 'utf-8');
      cache = { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
   } catch {
      cache = { ...DEFAULT_CONFIG };
   }

   return cache!;
}

async function persist(config: DashboardConfig): Promise<void> {
   await mkdir(CONFIG_DIR, { recursive: true });
   await writeFile(CONFIG_PATH, JSON.stringify(config, null, 3) + '\n');
}

export async function getDashboardConfig(): Promise<DashboardConfig> {
   return load();
}

export async function setDisplayName(workspacePath: string, name: string): Promise<void> {
   const config = await load();
   config.displayNames[workspacePath] = name;
   cache = config;
   await persist(config);
}

export async function removeDisplayName(workspacePath: string): Promise<void> {
   const config = await load();
   delete config.displayNames[workspacePath];
   cache = config;
   await persist(config);
}

export async function setPlanPreferences(preferences: string): Promise<void> {
   const config = await load();
   config.planPreferences = preferences.slice(0, 5000);
   cache = config;
   await persist(config);
}

export async function getPlanPreferences(): Promise<string> {
   const config = await load();
   return config.planPreferences;
}

export async function setAudioSettings(sttEnabled: boolean, sttShortcut: string): Promise<void> {
   const config = await load();
   config.sttEnabled = sttEnabled;
   config.sttShortcut = sttShortcut;
   cache = config;
   await persist(config);
}

export async function hideWorkspace(workspacePath: string): Promise<void> {
   const config = await load();
   if (!config.hiddenWorkspaces.includes(workspacePath)) {
      config.hiddenWorkspaces.push(workspacePath);
   }
   cache = config;
   await persist(config);
}

export async function unhideWorkspace(workspacePath: string): Promise<void> {
   const config = await load();
   config.hiddenWorkspaces = config.hiddenWorkspaces.filter(p => p !== workspacePath);
   cache = config;
   await persist(config);
}
