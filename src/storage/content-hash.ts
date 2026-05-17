import { createHash } from 'node:crypto';

export function contentHash(html: string): string {
   return createHash('sha256').update(html).digest('hex').slice(0, 16);
}
