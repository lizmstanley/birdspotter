import { effortEmailOf } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { areaName } from './areaName.ts';
import type { CountSession } from './countSession.ts';
import { savedAreaKey, type SavedArea } from './savedAreas.ts';

export interface ResultsEmail {
  readonly address: string;
  readonly subject: string;
}

/**
 * Read at share time from the saved copy of the area the count started in, so a counter who loads the compiler's
 * newer link before sharing sends to the newer address.
 * @returns null when the count had no area, its area is no longer saved, or the area link carries no plain results
 * or leader email
 */
export function resultsEmailFor(
  session: Pick<CountSession, 'circleCode' | 'areaCode'>,
  areas: readonly SavedArea[]
): ResultsEmail | null {
  const { circleCode, areaCode } = session;
  if (circleCode === null || areaCode === null) return null;
  const key = savedAreaKey({ circleCode, areaCode });
  const area = areas.find((saved) => saved.key === key)?.data;
  const address = area ? effortEmailOf(area) : undefined;
  if (!area || !address) return null;
  return { address, subject: `CBC party effort: ${areaName(area)}` };
}

/** @param body plain text with `\n` line breaks */
export function resultsMailto(email: ResultsEmail, body: string): string {
  // RFC 6068 wants CRLF line breaks in a mailto body.
  const fields = `subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
  return `mailto:${email.address}?${fields}`;
}
