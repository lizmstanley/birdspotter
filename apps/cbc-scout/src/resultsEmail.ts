import { isPlainEmail } from '@birdspotter/cbc-manager/services/plainEmail.ts';
import { areaName } from './areaName.ts';
import type { CountSession } from './countSession.ts';
import { savedAreaKey, savedCircleKey, type SavedEntry } from './savedAreas.ts';

export interface ResultsEmail {
  readonly address: string;
  readonly subject: string;
}

function emailOrNull(address: string | null, subjectName: string): ResultsEmail | null {
  if (!address || !isPlainEmail(address)) return null;
  return { address, subject: `CBC party effort: ${subjectName}` };
}

/** A count on a circle with no area goes to the compiler email Audubon lists for the circle. */
function circleEmail(circleCode: string, entries: readonly SavedEntry[]): ResultsEmail | null {
  const key = savedCircleKey(circleCode);
  const saved = entries.find((entry) => entry.key === key);
  const circle = saved?.kind === 'circle' ? saved.circle : null;
  return circle && emailOrNull(circle.compilerEmail, circle.name);
}

/**
 * Read at share time from the saved copy of the area or circle the count started in, so a counter who loads the
 * compiler's newer link before sharing sends to the newer address.
 * @returns null when the count had no circle, its area or circle is no longer saved, or it carries no plain email
 */
export function resultsEmailFor(
  session: Pick<CountSession, 'circleCode' | 'areaCode'>,
  entries: readonly SavedEntry[]
): ResultsEmail | null {
  const { circleCode, areaCode } = session;
  if (circleCode === null) return null;
  if (areaCode === null) return circleEmail(circleCode, entries);
  const key = savedAreaKey({ circleCode, areaCode });
  const saved = entries.find((entry) => entry.key === key);
  const area = saved?.kind === 'area' ? saved.data : null;
  return area && emailOrNull(area.resultsEmail ?? null, areaName(area));
}

/** @param body plain text with `\n` line breaks */
export function resultsMailto(email: ResultsEmail, body: string): string {
  // RFC 6068 wants CRLF line breaks in a mailto body.
  const fields = `subject=${encodeURIComponent(email.subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
  return `mailto:${email.address}?${fields}`;
}
