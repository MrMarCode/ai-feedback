interface DashboardConfig {
    displayNames: Record<string, string>;
    planPreferences: string;
    hiddenWorkspaces: string[];
    sttEnabled: boolean;
    sttShortcut: string;
}
export declare function getDashboardConfig(): Promise<DashboardConfig>;
export declare function setDisplayName(workspacePath: string, name: string): Promise<void>;
export declare function removeDisplayName(workspacePath: string): Promise<void>;
export declare function setPlanPreferences(preferences: string): Promise<void>;
export declare function getPlanPreferences(): Promise<string>;
export declare function setAudioSettings(sttEnabled: boolean, sttShortcut: string): Promise<void>;
export declare function hideWorkspace(workspacePath: string): Promise<void>;
export declare function unhideWorkspace(workspacePath: string): Promise<void>;
export {};
//# sourceMappingURL=dashboard-config.d.ts.map