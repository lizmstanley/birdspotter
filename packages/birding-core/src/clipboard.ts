export function canReadClipboard(): boolean {
  return typeof navigator.clipboard?.readText === 'function';
}

/** @returns the clipboard's text, or null when the browser refuses or fails to read it */
export async function readClipboardText(): Promise<string | null> {
  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}
