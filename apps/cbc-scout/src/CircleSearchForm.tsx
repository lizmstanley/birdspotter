import { useRef, useState, type FormEvent } from 'react';
import {
  findAudubonCirclesNear,
  MIN_CIRCLE_SEARCH_LENGTH,
  searchAudubonCircles,
  type AudubonCircleResult,
} from '@birdspotter/birding-core/audubonCircles.ts';
import type { LngLat } from '@birdspotter/birding-core/nearby.ts';
import {
  circleResultLabel,
  circleSearchFailedMessage,
  FINDING_LOCATION_NEAR_MESSAGE,
  NEAR_ME_MILES,
  NO_CIRCLES_MESSAGE,
  NO_CIRCLES_NEAR_MESSAGE,
  NO_LOCATION_NEAR_MESSAGE,
} from './circleSearch.ts';
import { foundCircleFrom, type FoundCircle } from './savedAreas.ts';

interface CircleChoice {
  readonly label: string;
  readonly circle: FoundCircle;
}

type SearchState =
  | { readonly status: 'idle' }
  | { readonly status: 'busy' }
  | { readonly status: 'found'; readonly choices: readonly CircleChoice[] }
  | { readonly status: 'failed'; readonly message: string };

interface CircleSearchFormProps {
  /** The phone's latest location, or null with location off. */
  readonly position: LngLat | null;
  /** Location is on, though it may have no first fix yet. */
  readonly isTracking: boolean;
  readonly onSave: (circle: FoundCircle) => void;
  readonly onClose: () => void;
}

/** Finds a count circle by its code or name, or near the phone, in Audubon's circle list, with no area link. */
export function CircleSearchForm({ position, isTracking, onSave, onClose }: CircleSearchFormProps) {
  const [draft, setDraft] = useState('');
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  // Only the latest search may change what shows.
  const requestRef = useRef(0);

  async function search(find: () => Promise<AudubonCircleResult[]>, emptyMessage: string): Promise<void> {
    const request = requestRef.current + 1;
    requestRef.current = request;
    setState({ status: 'busy' });
    try {
      const results = await find();
      if (requestRef.current !== request) return;
      const choices = results.flatMap((result) => {
        const circle = foundCircleFrom(result);
        return circle ? [{ label: circleResultLabel(result), circle }] : [];
      });
      setState(
        choices.length > 0 ? { status: 'found', choices } : { status: 'failed', message: emptyMessage }
      );
    } catch (error) {
      if (requestRef.current === request) setState({ status: 'failed', message: circleSearchFailedMessage(error, navigator.onLine) });
    }
  }

  function failNow(message: string): void {
    setState({ status: 'failed', message });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(() => searchAudubonCircles(draft), NO_CIRCLES_MESSAGE);
  }

  function findNearMe(): void {
    if (!position) failNow(isTracking ? FINDING_LOCATION_NEAR_MESSAGE : NO_LOCATION_NEAR_MESSAGE);
    else void search(() => findAudubonCirclesNear(position, NEAR_ME_MILES), NO_CIRCLES_NEAR_MESSAGE);
  }

  return (
    <form className="scout-paste" onSubmit={handleSubmit}>
      <label htmlFor="circle-search">Circle code or name</label>
      <input
        id="circle-search"
        type="search"
        autoComplete="off"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className="scout-actions">
        <button
          type="submit"
          className="birding-button-primary"
          disabled={draft.trim().length < MIN_CIRCLE_SEARCH_LENGTH || state.status === 'busy'}
        >
          Search
        </button>
        <button type="button" onClick={findNearMe} disabled={state.status === 'busy'}>
          Circles near me
        </button>
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
      {state.status === 'busy' && <p role="status">Searching circles…</p>}
      {state.status === 'failed' && <p role="alert">{state.message}</p>}
      {state.status === 'found' && (
        <ul className="scout-circle-results" aria-label="Circles found">
          {state.choices.map(({ label, circle }) => (
            <li key={circle.code}>
              <button type="button" onClick={() => onSave(circle)}>
                {label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
