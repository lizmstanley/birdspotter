import { EBIRD_SITE_URL } from './ebird.ts';
import type { LiveLocation } from './locationTracking.ts';
import type { LngLat } from './nearby.ts';
import { nearbyProgressText } from './nearbyProgress.ts';
import type { KeyProblem } from './nearbyRefresh.ts';
import { fetchedTimeText, noSignalText } from './noSignalText.ts';
import { refreshIntervalText, type RefreshMinutes } from './settings.ts';
import type { NearbyData } from './useNearbyData.ts';

interface NearbyStatusProps {
  readonly data: NearbyData;
  readonly live: LiveLocation;
  /** The point the rows are measured from, or null when none is known yet. */
  readonly origin: LngLat | null;
  readonly onFixKey: () => void;
}

const KEY_PROBLEM_TEXT: Readonly<Record<KeyProblem, string>> = {
  rejected: 'eBird rejected your API key. Fix it under eBird key in the menu.',
  unsendable: "Your eBird API key has a character an eBird key can't have. Fix it under eBird key in the menu.",
};

/** The eBird load's errors, and why no rows or no distances show yet. */
export function NearbyStatus({ data, live, origin, onFixKey }: NearbyStatusProps) {
  const progressText = nearbyProgressText(origin, live, data);
  return (
    <>
      {data.keyProblem && (
        <div className="birding-nearby-error" role="alert">
          <p>{KEY_PROBLEM_TEXT[data.keyProblem]}</p>
          <button type="button" className="birding-button-primary" onClick={onFixKey}>
            Fix eBird key
          </button>
        </div>
      )}
      {data.error && !data.keyProblem && (
        <p className="birding-nearby-error" role="alert">
          {data.error}
        </p>
      )}
      {data.hasNoSignal && <p role="status">{noSignalText(data.sightingsFetchedAt, data.hotspotsFetchedAt)}</p>}
      {progressText && <p role="status">{progressText}</p>}
    </>
  );
}

interface EbirdCreditProps {
  /** Null when the lists are one copy that is never refreshed. */
  readonly refreshMinutes: RefreshMinutes | null;
  readonly hasNoSignal: boolean;
  /** When eBird sent the sightings shown, or null when none are held. */
  readonly sightingsFetchedAt: number | null;
}

export function EbirdCredit({ refreshMinutes, hasNoSignal, sightingsFetchedAt }: EbirdCreditProps) {
  return (
    <p className="birding-nearby-credit">
      Bird data from{' '}
      <a href={EBIRD_SITE_URL} target="_blank" rel="noreferrer">
        eBird.org
      </a>
      {creditEnding(refreshMinutes, hasNoSignal, sightingsFetchedAt)}
    </p>
  );
}

function creditEnding(
  refreshMinutes: RefreshMinutes | null,
  hasNoSignal: boolean,
  sightingsFetchedAt: number | null
): string {
  if (refreshMinutes !== null) return hasNoSignal ? '.' : `, checked ${refreshIntervalText(refreshMinutes)}.`;
  const readAt = sightingsFetchedAt === null ? '' : `, read at ${fetchedTimeText(sightingsFetchedAt)}`;
  return `${readAt}. Add your own free eBird key under eBird key in the menu for live updates.`;
}
