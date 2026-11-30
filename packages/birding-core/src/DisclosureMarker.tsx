import { Chevron } from './icons.tsx';

/** Points right; `birding.css` turns the wrapper down while its section is open, since `Chevron` sets its own turn inline. */
export function DisclosureMarker() {
  return (
    <span className="birding-disclosure-marker">
      <Chevron direction="right" />
    </span>
  );
}
