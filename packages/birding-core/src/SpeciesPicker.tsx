import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { CloseIcon } from './icons.tsx';
import { matchingSpecies, type SpeciesChoice } from './nearby.ts';

interface SpeciesPickerProps {
  readonly choices: readonly SpeciesChoice[];
  readonly picked: SpeciesChoice | null;
  readonly onPick: (picked: SpeciesChoice | null) => void;
}

/** A species field that suggests the species whose name holds the typed text, and takes only one of them. */
export function SpeciesPicker({ choices, picked, onPick }: SpeciesPickerProps) {
  const inputId = useId();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [text, setText] = useState(picked?.comName ?? '');
  const [isOpen, setIsOpen] = useState(false);
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [shownPick, setShownPick] = useState(picked);
  const matches = useMemo(() => matchingSpecies(choices, text), [choices, text]);
  const isListShown = isOpen && text.trim() !== '';
  const activeIndex = matches.findIndex((choice) => choice.speciesCode === activeCode);
  const activeChoice: SpeciesChoice | undefined = isListShown ? matches[activeIndex] : undefined;
  const optionId = (choice: SpeciesChoice): string => `${listId}-${choice.speciesCode}`;
  const activeId = activeChoice && optionId(activeChoice);

  // The pick can clear from outside, when the species leaves the list.
  if (picked !== shownPick) {
    setShownPick(picked);
    setText(picked?.comName ?? '');
  }

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function close() {
    setIsOpen(false);
    setActiveCode(null);
  }

  function pick(choice: SpeciesChoice) {
    onPick(choice);
    setText(choice.comName);
    close();
  }

  function clear(event: MouseEvent<HTMLButtonElement>) {
    // The button goes once nothing is picked, so keyboard focus moves to the field. A tap leaves focus alone, so no
    // on-screen keyboard covers the list.
    if (document.activeElement === event.currentTarget) inputRef.current?.focus();
    onPick(null);
    setText('');
    close();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setIsOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = matches[Math.min(Math.max(activeIndex + step, 0), matches.length - 1)];
      setActiveCode(next?.speciesCode ?? null);
      return;
    }
    if (event.key === 'Enter' && activeChoice) {
      event.preventDefault();
      pick(activeChoice);
      return;
    }
    if (event.key === 'Escape' && isListShown) {
      event.preventDefault();
      close();
    }
  }

  return (
    <div className="birding-species-picker">
      <label htmlFor={inputId}>Species</label>
      <div className="birding-species-field">
        {/* Not type="search": Escape in a search field clears it, and Escape here must only close the suggestions. */}
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isListShown}
          aria-controls={listId}
          aria-activedescendant={activeId}
          placeholder="All species"
          enterKeyHint="done"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setIsOpen(true);
            setActiveCode(null);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            close();
            setText(picked?.comName ?? '');
          }}
        />
        {picked && (
          <button
            type="button"
            className="birding-icon-button"
            aria-label="Show all species"
            // Keeps focus where it is, so a tap does not blur the field mid-edit.
            onMouseDown={(event) => event.preventDefault()}
            onClick={clear}
          >
            <CloseIcon />
          </button>
        )}
        <ul
          id={listId}
          role="listbox"
          aria-label="Species"
          hidden={!isListShown}
          // Keeps focus in the field, so a tap picks before the field's blur resets the text.
          onMouseDown={(event) => event.preventDefault()}
        >
          {matches.length === 0 && (
            <li role="option" aria-disabled="true" aria-selected="false">
              No species match
            </li>
          )}
          {matches.map((choice) => (
            <li
              key={choice.speciesCode}
              id={optionId(choice)}
              role="option"
              aria-selected={choice === activeChoice}
              onClick={() => {
                // Drops the on-screen keyboard so the filtered list shows. First, so the pick's text outlasts the blur's.
                inputRef.current?.blur();
                pick(choice);
              }}
            >
              {choice.comName}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
