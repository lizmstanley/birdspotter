import type { CountSession } from './countSession.ts';

/**
 * @returns which count the details belong to: the same count running and stopped are two, so stopping a count or
 * starting a new one shows its details closed; null with no count
 */
export function countDetailsKey(session: CountSession | null): string | null {
  if (!session) return null;
  return `${session.partyId}:${session.stopTime === null ? 'running' : 'stopped'}`;
}
