import { useRef, useState, type FormEvent } from 'react';
import { DismissibleMessage } from '@birdspotter/birding-core/DismissibleMessage.tsx';
import { MIN_PLACE_SEARCH_LENGTH, searchPlaces, type FoundPlace } from '@birdspotter/birding-core/placeSearch.ts';
import { noPlacesMessage, placeLabel, placeSearchFailedMessage, placeSearchWaitMs } from './placeSearch.ts';

type SearchState =
  | { readonly status: 'idle' }
  | { readonly status: 'busy' }
  | { readonly status: 'found'; readonly places: readonly FoundPlace[] }
  | { readonly status: 'failed'; readonly message: string };

interface PlaceSearchProps {
  /** False until the map has loaded, so a pick can always move it. */
  readonly isReady: boolean;
  readonly onPick: (place: FoundPlace) => void;
}

/** Finds a place by name on submit, never per keystroke, as Nominatim's usage policy asks. */
export function PlaceSearch({ isReady, onPick }: PlaceSearchProps) {
  const [draft, setDraft] = useState('');
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  const lastSentAtRef = useRef<number | null>(null);

  // The Search button stays disabled while busy, so searches never overlap.
  async function search(query: string): Promise<void> {
    setState({ status: 'busy' });
    const waitMs = placeSearchWaitMs(lastSentAtRef.current, Date.now());
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    lastSentAtRef.current = Date.now();
    try {
      const places = await searchPlaces(query);
      setState(places.length > 0 ? { status: 'found', places } : { status: 'failed', message: noPlacesMessage(query) });
    } catch (error) {
      setState({ status: 'failed', message: placeSearchFailedMessage(error, navigator.onLine) });
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void search(draft);
  }

  function pick(place: FoundPlace): void {
    setState({ status: 'idle' });
    onPick(place);
  }

  return (
    <form className="birdspotter-place-search" role="search" onSubmit={handleSubmit}>
      <div className="birdspotter-place-search-row">
        <input
          type="search"
          aria-label="Place name"
          placeholder="Search a town, park, or address"
          enterKeyHint="search"
          autoComplete="off"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button
          type="submit"
          className="birding-button-primary"
          disabled={!isReady || draft.trim().length < MIN_PLACE_SEARCH_LENGTH || state.status === 'busy'}
        >
          Search
        </button>
      </div>
      {state.status === 'busy' && <p role="status">Searching places…</p>}
      {state.status === 'failed' && (
        <DismissibleMessage className="birdspotter-error" onDismiss={() => setState({ status: 'idle' })}>
          {state.message}
        </DismissibleMessage>
      )}
      {state.status === 'found' && (
        <>
          <ul className="birdspotter-place-results" aria-label="Places found">
            {state.places.map((place) => (
              <li key={`${place.lat},${place.lng},${place.name}`}>
                <button type="button" onClick={() => pick(place)}>
                  {placeLabel(place)}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setState({ status: 'idle' })}>
            Close
          </button>
        </>
      )}
    </form>
  );
}
