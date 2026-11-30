import { useId } from 'react';

/** The home screen icon's pin in one color, with the bird cut out so the bar shows through. */
export function BirdspotterMark() {
  const birdHoleId = useId();
  return (
    <svg
      className="birding-bar-mark"
      viewBox="111 64.9 290 385.1"
      width="18"
      height="24"
      aria-hidden="true"
      focusable="false"
    >
      <mask id={birdHoleId}>
        <rect x="111" y="64.9" width="290" height="385.1" fill="#fff" />
        <g fill="#000">
          <ellipse cx="245" cy="228" rx="72" ry="46" transform="rotate(-22 245 228)" />
          <circle cx="298" cy="178" r="34" />
          <path d="M326 166 L362 178 L326 190 Z" />
          <path d="M190 248 L138 290 L176 284 L160 312 L214 262 Z" />
        </g>
      </mask>
      <path
        d="M256 450 L140.5 297.6 A145 145 0 1 1 371.5 297.6 Z"
        fill="currentColor"
        mask={`url(#${birdHoleId})`}
      />
    </svg>
  );
}
