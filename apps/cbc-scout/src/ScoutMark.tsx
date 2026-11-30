import { useId } from 'react';

/** The home screen icon's disc in one color, with the bird cut out so the bar shows through. */
export function ScoutMark() {
  const birdHoleId = useId();
  return (
    <svg
      className="birding-bar-mark"
      viewBox="76 76 360 360"
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
    >
      <mask id={birdHoleId}>
        <rect x="76" y="76" width="360" height="360" fill="#fff" />
        <g fill="#000" transform="translate(6 28)">
          <ellipse cx="245" cy="228" rx="72" ry="46" transform="rotate(-22 245 228)" />
          <circle cx="298" cy="178" r="34" />
          <path d="M326 166 L362 178 L326 190 Z" />
          <path d="M190 248 L138 290 L176 284 L160 312 L214 262 Z" />
        </g>
      </mask>
      <circle cx="256" cy="256" r="180" fill="currentColor" mask={`url(#${birdHoleId})`} />
    </svg>
  );
}
