import type { CSSProperties, ReactNode } from 'react';

interface IconSvgProps {
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly children: ReactNode;
}

/** Hidden from screen readers and focus: the button or link around an icon carries the name. */
function IconSvg({ className, style, children }: IconSvgProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export function MenuIcon() {
  return (
    <IconSvg>
      <path d="M3 6h18M3 12h18M3 18h18" />
    </IconSvg>
  );
}

export function EyeIcon({ isCrossed }: { readonly isCrossed: boolean }) {
  return (
    <IconSvg>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {isCrossed && <path d="M3 3l18 18" />}
    </IconSvg>
  );
}

export function SearchIcon() {
  return (
    <IconSvg>
      <circle cx="10" cy="10" r="6" />
      <path d="M14.5 14.5L20 20" />
    </IconSvg>
  );
}

export type ChevronDirection = 'up' | 'down' | 'left' | 'right';

const CHEVRON_ROTATION: Readonly<Record<ChevronDirection, number>> = { down: 0, left: 90, up: 180, right: 270 };

export function Chevron({ direction }: { readonly direction: ChevronDirection }) {
  return (
    <IconSvg className="birding-chevron" style={{ transform: `rotate(${CHEVRON_ROTATION[direction]}deg)` }}>
      <path d="M6 9l6 6 6-6" />
    </IconSvg>
  );
}

export function DirectionsIcon() {
  return (
    <IconSvg>
      <path d="M3 11l19-9-9 19-2-8z" />
    </IconSvg>
  );
}

export function EmptyListIcon() {
  return (
    <IconSvg>
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    </IconSvg>
  );
}

export function PinIcon() {
  return (
    <IconSvg>
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z" />
      <circle cx="12" cy="10" r="3" />
    </IconSvg>
  );
}
