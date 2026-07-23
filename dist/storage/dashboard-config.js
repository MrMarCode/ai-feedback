import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
const CONFIG_DIR = join(homedir(), '.ai-feedback');
const CONFIG_PATH = join(CONFIG_DIR, 'dashboard-config.json');
const DEFAULT_CONFIG = {
    displayNames: {},
    planPreferences: '',
    hiddenWorkspaces: [],
    sttEnabled: true,
    sttShortcut: 'Alt+KeyA',
};
let cache = null;
async function load() {
    if (cache)
        return cache;
    try {
        const raw = await readFile(CONFIG_PATH, 'utf-8');
        cache = { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    }
    catch {
        cache = { ...DEFAULT_CONFIG };
    }
    return cache;
}
async function persist(config) {
    await mkdir(CONFIG_DIR, { recursive: true });
    await writeFile(CONFIG_PATH, JSON.stringify(config, null, 3) + '\n');
}
export async function getDashboardConfig() {
    return load();
}
export async function setDisplayName(workspacePath, name) {
    const config = await load();
    config.displayNames[workspacePath] = name;
    cache = config;
    await persist(config);
}
export async function removeDisplayName(workspacePath) {
    const config = await load();
    delete config.displayNames[workspacePath];
    cache = config;
    await persist(config);
}
export async function setPlanPreferences(preferences) {
    const config = await load();
    config.planPreferences = preferences.slice(0, 5000);
    cache = config;
    await persist(config);
}
export async function getPlanPreferences() {
    const config = await load();
    return config.planPreferences;
}
export async function setAudioSettings(sttEnabled, sttShortcut) {
    const config = await load();
    config.sttEnabled = sttEnabled;
    config.sttShortcut = sttShortcut;
    cache = config;
    await persist(config);
}
export async function hideWorkspace(workspacePath) {
    const config = await load();
    if (!config.hiddenWorkspaces.includes(workspacePath)) {
        config.hiddenWorkspaces.push(workspacePath);
    }
    cache = config;
    await persist(config);
}
export async function unhideWorkspace(workspacePath) {
    const config = await load();
    config.hiddenWorkspaces = config.hiddenWorkspaces.filter(p => p !== workspacePath);
    cache = config;
    await persist(config);
}
//# sourceMappingURL=dashboard-config.js.map