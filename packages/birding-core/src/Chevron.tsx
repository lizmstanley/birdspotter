export type ChevronDirection = 'up' | 'down' | 'left' | 'right';

const ROTATION: Readonly<Record<ChevronDirection, number>> = { down: 0, left: 90, up: 180, right: 270 };

/** A chevron drawn as an inline SVG, so it looks the same on every phone. The button around it carries the name. */
export function Chevron({ direction }: { readonly direction: ChevronDirection }) {
  return (
    <svg
      className="birding-chevron"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
      style={{ transform: `rotate(${ROTATION[direction]}deg)` }}
    >
      <path
        d="M6 9l6 6 6-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
