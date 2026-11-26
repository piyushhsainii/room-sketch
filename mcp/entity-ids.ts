import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';

const context = new AsyncLocalStorage<{ seed: string; next: number }>();

export function withEntityIds<T>(seed: string, run: () => T): T {
  return context.run({ seed, next: 0 }, run);
}

export function entityId() {
  const state = context.getStore();
  if (!state) return randomUUID();
  const bytes = createHash('sha256').update(`${state.seed}/${state.next++}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
