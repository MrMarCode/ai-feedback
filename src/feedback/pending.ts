export interface FeedbackPayload {
   annotations: { quote: string; comment: string; xpath: string }[];
   inputValues: Record<string, unknown>;
   submittedAt: string;
}

interface PendingEntry {
   message?: string;
   resolve: (payload: FeedbackPayload) => void;
}

const pending = new Map<string, PendingEntry>();

export function waitForFeedback(planId: string, message?: string): Promise<FeedbackPayload> {
   return new Promise((resolve) => {
      pending.set(planId, { message, resolve });
   });
}

export function submitFeedback(planId: string, payload: FeedbackPayload): boolean {
   const entry = pending.get(planId);
   if (!entry) {
      return false;
   }

   pending.delete(planId);
   entry.resolve(payload);
   return true;
}

export function isPending(planId: string): boolean {
   return pending.has(planId);
}

export function getPendingMessage(planId: string): string | undefined {
   return pending.get(planId)?.message;
}

export function allPending(): string[] {
   return Array.from(pending.keys());
}
