export const UNCHECKED_KEY_TEXT =
  "Your eBird key is saved, but eBird couldn't check it yet. If eBird turns it down later, the lists will say so.";

/**
 * @param shown the app's message line before the save
 * @param isChecked whether eBird checked the saved key
 * @returns the message line after the save
 */
export function messageAfterKeySave(shown: string | null, isChecked: boolean): string | null {
  if (!isChecked) return UNCHECKED_KEY_TEXT;
  return shown === UNCHECKED_KEY_TEXT ? null : shown;
}
