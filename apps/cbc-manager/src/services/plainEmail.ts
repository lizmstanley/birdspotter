// Mail apps percent-decode a mailto address and split it at `,` or `;`, so those would add recipients or fields.
const PLAIN_EMAIL = /^[^\s@?#&%,;]+@[^\s@?#&%,;]+$/;

/** One address with no spaces and nothing a `mailto:` link would read as another recipient or a prefilled field. Trims first. */
export function isPlainEmail(text: string): boolean {
  return PLAIN_EMAIL.test(text.trim());
}
