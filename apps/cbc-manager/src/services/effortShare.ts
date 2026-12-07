/** How CBC Scout counters send their effort. Email is the default, so links and rows without a choice mean email. */
export type EffortShare =
  | { readonly kind: 'email' }
  | { readonly kind: 'form'; readonly url: string }
  | { readonly kind: 'none' };

export type EffortShareKind = EffortShare['kind'];

export const EMAIL_EFFORT_SHARE: EffortShare = { kind: 'email' };

/** Room for a pre-filled form link with every placeholder, while the area link still fits one QR code. */
export const EFFORT_FORM_URL_MAX_LENGTH = 1000;

export const EFFORT_PLACEHOLDERS = [
  'area',
  'date',
  'start',
  'end',
  'hours',
  'miles',
  'participants',
  'foot_hours',
  'foot_miles',
  'car_hours',
  'car_miles',
] as const;

export type EffortPlaceholder = (typeof EFFORT_PLACEHOLDERS)[number];

export type EffortValues = Readonly<Record<EffortPlaceholder, string>>;

// Form sites percent-encode what is typed into a pre-filled field, so `{hours}` arrives as `%7Bhours%7D`.
const PLACEHOLDER = /\{([A-Za-z_]+)\}|%7B([A-Za-z_]+)%7D/gi;

function isEffortPlaceholder(name: string): name is EffortPlaceholder {
  return (EFFORT_PLACEHOLDERS as readonly string[]).includes(name);
}

/** An `https` address that parses, with no surrounding spaces, up to `EFFORT_FORM_URL_MAX_LENGTH`. */
export function isEffortFormUrl(text: string): boolean {
  // `URL` lowercases the scheme; the database check reads the text as typed.
  if (!text.startsWith('https://') || text.length > EFFORT_FORM_URL_MAX_LENGTH || /\s/.test(text)) return false;
  try {
    return new URL(text).protocol === 'https:';
  } catch {
    return false;
  }
}

/** @returns each `{name}` in the address that is not a placeholder, once, in order */
export function unknownPlaceholders(url: string): string[] {
  const names = [...url.matchAll(PLACEHOLDER)].map((match) => match[1] ?? match[2]);
  return [...new Set(names.filter((name) => !isEffortPlaceholder(name.toLowerCase())))];
}

/** Replaces each placeholder with its URL-encoded value; anything else stays as typed. */
export function fillEffortForm(url: string, values: EffortValues): string {
  return url.replace(PLACEHOLDER, (token: string, braced: string | undefined, encoded: string | undefined) => {
    const name = (braced ?? encoded ?? '').toLowerCase();
    return isEffortPlaceholder(name) ? encodeURIComponent(values[name]) : token;
  });
}
