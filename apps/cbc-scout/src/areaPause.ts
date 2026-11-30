import type { AreaLinkData } from '@birdspotter/cbc-manager/services/areaLink.ts';
import { isInsideStatus, type AreaStatus, type OutsideArrival } from './areaStatus.ts';
import { isRecording, type CountSession } from './countSession.ts';

/** `left`: the count paused because the counter left its area. `back`: the counter is back in it. */
export type AreaPausePrompt = 'left' | 'back';

export interface PromptDismissal {
  readonly pauseStart: number;
  readonly prompt: AreaPausePrompt;
}

/** The area status tests the active area, which tells about the count only when the count started in it. */
export function isCountArea(session: CountSession | null, area: AreaLinkData | null): boolean {
  return session !== null && area !== null && session.areaCode === area.areaCode && session.circleCode === area.circleCode;
}

/**
 * A count found outside, after a reload or with location back on, pauses too, unless the counter chose to count
 * outside, so a confirmed resume does not pause again in a loop.
 */
export function shouldPauseOnOutside(session: CountSession | null, arrival: OutsideArrival): boolean {
  if (!isRecording(session)) return false;
  return arrival === 'left' || !session.isCountingOutside;
}

/**
 * Which prompt a count paused on leaving its area shows. Dismissing `back` also dismisses `left` for that pause, so
 * walking back out after choosing to stay paused shows nothing new.
 * @param status the settled status against the count's own area, or null when unknown
 * @returns null when the count is not paused on leaving its area, the status is unknown, or the prompt was dismissed
 */
export function areaPausePrompt(
  session: CountSession | null,
  status: AreaStatus | null,
  dismissed: PromptDismissal | null
): AreaPausePrompt | null {
  if (!session || session.stopTime !== null || !status) return null;
  const pause = session.pauses.at(-1);
  if (!pause || pause.end !== null || pause.reason !== 'left-area') return null;
  const prompt = isInsideStatus(status) ? 'back' : 'left';
  if (dismissed?.pauseStart !== pause.start) return prompt;
  return dismissed.prompt === 'back' || dismissed.prompt === prompt ? null : prompt;
}
