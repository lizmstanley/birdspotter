import { useRef, useState, type FormEvent } from 'react';
import { MIN_CIRCLE_SEARCH_LENGTH, searchAudubonCircles } from '@birdspotter/birding-core/audubonCircles.ts';
import { describeError } from '@birdspotter/birding-core/describeError.ts';
import { circleResultLabel, NO_SIGNAL_SEARCH_MESSAGE, noCirclesMessage } from './circleSearch.ts';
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
  readonly onSave: (circle: FoundCircle) => void;
  readonly onClose: () => void;
}

/** Finds a count circle by its code or name on Audubon's circle map, with no area link. */
export function CircleSearchForm({ onSave, onClose }: CircleSearchFormProps) {
  const [draft, setDraft] = useState('');
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  // Only the latest search may change what shows.
  const requestRef = useRef(0);

  async function search(text: string): Promise<void> {
    const request = requestRef.current + 1;
    requestRef.current = request;
    setState({ status: 'busy' });
    try {
      const results = await searchAudubonCircles(text);
      if (requestRef.current !== request) return;
      const choices = results.flatMap((result) => {
        const circle = foundCircleFrom(result);
        return circle ? [{ label: circleResultLabel(result), circle }] : [];
      });
      setState(
        choices.length > 0 ? { status: 'found', choices } : { status: 'failed', message: noCirclesMessage(navigator.onLine) }
      );
    } catch (error) {
      if (requestRef.current === request) setState({ status: 'failed', message: describeError(error) });
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (navigator.onLine) void search(draft);
    else setState({ status: 'failed', message: NO_SIGNAL_SEARCH_MESSAGE });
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
        <button type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
      {state.status === 'busy' && <p role="status">Searching Audubon&apos;s circles…</p>}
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
