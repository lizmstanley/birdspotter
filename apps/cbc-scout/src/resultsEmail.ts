import type { CircleLeader } from '@birdspotter/birding-core/audubonCirclePage.ts';
import { isPlainEmail } from '@birdspotter/cbc-manager/services/plainEmail.ts';
import { areaName } from './areaName.ts';
import type { CountSession } from './countSession.ts';
import { countAreaData, savedCircleKey, type SavedEntry } from './savedAreas.ts';

export interface ResultsEmail {
  readonly address: string;
  readonly subject: string;
}

function emailOrNull(address: string | null, subjectName: string): ResultsEmail | null {
  if (!address || !isPlainEmail(address)) return null;
  return { address, subject: `CBC party effort: ${subjectName}` };
}

/** A count on a circle with no area goes to the first leader Audubon lists now with a plain email. */
function circleEmail(circleCode: string, entries: readonly SavedEntry[], leaders: readonly CircleLeader[]): ResultsEmail | null {
  const key = savedCircleKey(circleCode);
  const saved = entries.find((entry) => entry.key === key);
  const circle = saved?.kind === 'circle' ? saved.circle : null;
  const leader = leaders.find((candidate) => candidate.email !== null && isPlainEmail(candidate.email));
  return circle && leader ? emailOrNull(leader.email, circle.name) : null;
}

/**
 * Read at share time from the saved copy of the area the count started in, so a counter who loads the compiler's
 * newer link before sharing sends to the newer address. A count on a circle with no area uses the leaders read
 * live from Audubon, which are never saved.
 * @param circleLeaders the circle's leaders as read live; empty while unread or unreadable
 * @returns null when the count had no circle, its area or circle is no longer saved, or no plain email is found
 */
export function resultsEmailFor(
  session: Pick<CountSession, 'circleCode' | 'areaCode'>,
  entries: readonly SavedEntry[],
  circleLeaders: readonly CircleLeader[]
): ResultsEmail | null {
  const { circleCode, areaCode } = session;
  if (circleCode === null) return null;
  if (areaCode === null) return circleEmail(circleCode, entries, circleLeaders);
  const area = countAreaData({ circleCode, areaCode }, entries);
  return area && emailOrNull(area.resultsEmail ?? null, areaName(area));
}

const NO_ADDRESS_SUBJECT = 'CBC party effort';

/**
 * @param email null for a new email with no address, for the counter to fill in
 * @param body plain text with `\n` line breaks
 */
export function resultsMailto(email: ResultsEmail | null, body: string): string {
  const subject = email?.subject ?? NO_ADDRESS_SUBJECT;
  // RFC 6068 wants CRLF line breaks in a mailto body.
  const fields = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
  return `mailto:${email?.address ?? ''}?${fields}`;
}
