const pending = new Map();
export function waitForFeedback(planId, message) {
    return new Promise((resolve) => {
        pending.set(planId, { message, resolve });
    });
}
export function submitFeedback(planId, payload) {
    const entry = pending.get(planId);
    if (!entry) {
        return false;
    }
    pending.delete(planId);
    entry.resolve(payload);
    return true;
}
export function isPending(planId) {
    return pending.has(planId);
}
export function getPendingMessage(planId) {
    return pending.get(planId)?.message;
}
export function allPending() {
    return Array.from(pending.keys());
}
//# sourceMappingURL=pending.js.map