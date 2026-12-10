import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DISCUSSIONS_URL } from './Help.tsx';
import { MenuIcon } from './icons.tsx';
import { menuScreens, screenTitle, type AppScreen, type Screen } from './screens.ts';

const MENU_ID = 'birding-menu';

interface BirdingBarProps<AppScreenId extends string> {
  readonly title: string;
  /** The app's own glyph, shown before the title. */
  readonly mark?: ReactNode;
  /** Shown in the menu before the core's screens. */
  readonly appScreens?: readonly AppScreen<AppScreenId>[];
  readonly onOpen: (screen: Screen | NoInfer<AppScreenId>) => void;
}

/** The top bar, with a menu that opens each screen. */
export function BirdingBar<AppScreenId extends string = never>({
  title,
  mark,
  appScreens = [],
  onOpen,
}: BirdingBarProps<AppScreenId>) {
  const [isOpen, setIsOpen] = useState(false);
  const barRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key === 'Escape') setIsOpen(false);
    }
    function closeOnTapOutside(event: PointerEvent): void {
      if (event.target instanceof Node && !barRef.current?.contains(event.target)) setIsOpen(false);
    }
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOnTapOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOnTapOutside);
    };
  }, [isOpen]);

  function open(screen: Screen | AppScreenId): void {
    setIsOpen(false);
    onOpen(screen);
  }

  return (
    <header ref={barRef} className="birding-bar">
      <button
        type="button"
        className="birding-bar-menu"
        aria-label="Menu"
        aria-expanded={isOpen}
        aria-controls={MENU_ID}
        onClick={() => setIsOpen((wasOpen) => !wasOpen)}
      >
        <MenuIcon />
      </button>
      {mark}
      <span className="birding-bar-title">{title}</span>
      <nav id={MENU_ID} className="birding-menu" hidden={!isOpen} aria-label="Menu">
        <ul>
          {menuScreens(appScreens).map((screen) => (
            <li key={screen.id}>
              <button type="button" onClick={() => open(screen.id)}>
                {screen.title}
              </button>
            </li>
          ))}
          <li>
            <a
              href={DISCUSSIONS_URL}
              target="_blank"
              rel="noreferrer"
              title="Questions, ideas, or something not working? Tell me on GitHub Discussions. Opens in a new tab."
              onClick={() => setIsOpen(false)}
            >
              Feedback
            </a>
          </li>
        </ul>
      </nav>
    </header>
  );
}

interface BirdingScreenProps<AppScreenId extends string> {
  readonly screen: Screen | NoInfer<AppScreenId>;
  /** The same list the menu bar takes, for the screen's title. */
  readonly appScreens?: readonly AppScreen<AppScreenId>[];
  /** Names what closing returns to, such as the map. */
  readonly closeText: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** A full screen over what opened it, which stays mounted beneath it. */
export function BirdingScreen<AppScreenId extends string = never>({
  screen,
  appScreens = [],
  closeText,
  onClose,
  children,
}: BirdingScreenProps<AppScreenId>) {
  const backRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    // The control that opened the screen is covered now, so focus would otherwise fall to the page.
    backRef.current?.focus();
  }, []);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent): void {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return (
    <section className="birding-screen" aria-labelledby="birding-screen-title">
      <header className="birding-bar">
        <button ref={backRef} type="button" onClick={onClose}>
          {closeText}
        </button>
        <h1 id="birding-screen-title" className="birding-bar-title">
          {screenTitle(screen, appScreens)}
        </h1>
      </header>
      <div className="birding-screen-body">{children}</div>
    </section>
  );
}
