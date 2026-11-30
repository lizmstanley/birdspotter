import { useRef } from 'react';
import { speciesSearchKey } from './nearby.ts';

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="10" cy="10" r="6" />
      <path d="M14.5 14.5L20 20" />
    </svg>
  );
}

interface ListSearchProps {
  /** Names the button, the popup, and its field, such as "Find a species". */
  readonly label: string;
  /** Starts the active search line, such as "Species matching". */
  readonly matchingText: string;
  readonly search: string;
  readonly onSearchChange: (search: string) => void;
}

/** A magnifying-glass button that opens a search popup, and the active search with a way to clear it. */
export function ListSearch({ label, matchingText, search, onSearchChange }: ListSearchProps) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isSearchActive = speciesSearchKey(search) !== '';

  function openPopup() {
    dialogRef.current?.showModal();
    inputRef.current?.focus();
  }

  function clearSearch() {
    onSearchChange('');
    buttonRef.current?.focus();
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="birding-icon-button"
        aria-label={label}
        aria-haspopup="dialog"
        onClick={openPopup}
      >
        <SearchIcon />
      </button>
      <dialog
        ref={dialogRef}
        className="birding-search-popup"
        aria-label={label}
        onClose={() => buttonRef.current?.focus()}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
      >
        <form method="dialog">
          <label>
            {label}
            {/* Not type="search": Escape in a search field clears it, and Escape here must only close the popup. */}
            <input
              ref={inputRef}
              type="text"
              enterKeyHint="done"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </label>
          <button type="submit" className="birding-button-primary">Done</button>
        </form>
      </dialog>
      {isSearchActive && (
        <div className="birding-search-chip">
          <span>{matchingText} &ldquo;{search.trim()}&rdquo;</span>
          <button type="button" onClick={clearSearch}>
            Clear search
          </button>
        </div>
      )}
    </>
  );
}
