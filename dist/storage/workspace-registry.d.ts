type Registry = Record<string, string>;
export declare function registerWorkspace(planId: string, workspacePath: string): Promise<void>;
export declare function lookupWorkspace(planId: string): Promise<string | undefined>;
export declare function removeWorkspace(planId: string): Promise<void>;
export declare function removeWorkspacePath(workspacePath: string): Promise<void>;
export declare function addWorkspacePath(workspacePath: string): Promise<void>;
export declare function allWorkspaces(): Promise<Registry>;
export {};
//# sourceMappingURL=workspace-registry.d.ts.map