import { isPlainEmail } from '@birdspotter/cbc-manager/services/plainEmail.ts';
import { areaName } from './areaName.ts';
import type { CountSession } from './countSession.ts';
import { countAreaData, type SavedEntry } from './savedAreas.ts';

export interface ResultsEmail {
  readonly address: string;
  readonly subject: string;
}

function emailOrNull(address: string | null, subjectName: string): ResultsEmail | null {
  if (!address || !isPlainEmail(address)) return null;
  return { address, subject: `CBC party effort: ${subjectName}` };
}

/**
 * Read at share time from the saved copy of the area the count started in, so a counter who loads the compiler's
 * newer link before sharing sends to the newer address.
 * @returns null when the count had no area, its area is no longer saved, or the link has no plain results email
 */
export function resultsEmailFor(
  session: Pick<CountSession, 'circleCode' | 'areaCode'>,
  entries: readonly SavedEntry[]
): ResultsEmail | null {
  const area = countAreaData(session, entries);
  return area && emailOrNull(area.resultsEmail ?? null, areaName(area));
}

/** @param body plain text with `\n` line breaks */
export function resultsMailto(email: ResultsEmail, body: string): string {
  // RFC 6068 wants CRLF line breaks in a mailto body.
  const fields = `subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
  return `mailto:${email.address}?${fields}`;
}
