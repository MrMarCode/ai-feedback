export interface FeedbackPayload {
    annotations: {
        quote: string;
        comment: string;
        xpath: string;
    }[];
    inputValues: Record<string, unknown>;
    submittedAt: string;
}
export declare function waitForFeedback(planId: string, message?: string): Promise<FeedbackPayload>;
export declare function submitFeedback(planId: string, payload: FeedbackPayload): boolean;
export declare function isPending(planId: string): boolean;
export declare function getPendingMessage(planId: string): string | undefined;
export declare function allPending(): string[];
//# sourceMappingURL=pending.d.ts.map