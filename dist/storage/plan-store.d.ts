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
export declare function createPlan(planId: string, html: string, workspacePath: string): Promise<PlanMeta>;
export declare function readPlan(planId: string): Promise<string>;
export declare function readAnnotations(planId: string): Promise<Annotation[]>;
export declare function saveAnnotations(planId: string, annotations: Annotation[]): Promise<void>;
export declare function listVersions(planId: string): Promise<{
    version: number;
    modifiedAt: string;
}[]>;
export declare function backupCurrentVersion(planId: string): Promise<number>;
export declare function writePlan(planId: string, html: string): Promise<PlanMeta>;
export declare function getPlanFilePath(planId: string): Promise<string>;
//# sourceMappingURL=plan-store.d.ts.map