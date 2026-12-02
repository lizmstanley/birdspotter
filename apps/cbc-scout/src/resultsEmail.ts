import { isPlainEmail } from '@birdspotter/cbc-manager/services/plainEmail.ts';
import { areaName } from './areaName.ts';
import type { CountSession } from './countSession.ts';
import { savedAreaKey, type SavedEntry } from './savedAreas.ts';

export interface ResultsEmail {
  readonly address: string;
  readonly subject: string;
}

/**
 * Read at share time from the saved copy of the area the count started in, so a counter who loads the compiler's
 * newer link before sharing sends to the newer address.
 * @returns null when the count had no area, its area is no longer saved, or the area link carries no plain results
 * email
 */
export function resultsEmailFor(
  session: Pick<CountSession, 'circleCode' | 'areaCode'>,
  areas: readonly SavedEntry[]
): ResultsEmail | null {
  const { circleCode, areaCode } = session;
  if (circleCode === null || areaCode === null) return null;
  const key = savedAreaKey({ circleCode, areaCode });
  const saved = areas.find((entry) => entry.key === key);
  const area = saved?.kind === 'area' ? saved.data : null;
  if (!area?.resultsEmail || !isPlainEmail(area.resultsEmail)) return null;
  return { address: area.resultsEmail, subject: `CBC party effort: ${areaName(area)}` };
}

/** @param body plain text with `\n` line breaks */
export function resultsMailto(email: ResultsEmail, body: string): string {
  // RFC 6068 wants CRLF line breaks in a mailto body.
  const fields = `subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
  return `mailto:${email.address}?${fields}`;
}
