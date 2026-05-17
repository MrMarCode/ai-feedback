import { createHash } from 'node:crypto';
export function contentHash(html) {
    return createHash('sha256').update(html).digest('hex').slice(0, 16);
}
//# sourceMappingURL=content-hash.js.map