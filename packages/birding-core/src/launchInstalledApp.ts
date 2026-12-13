/** No app answers this scheme, which is what makes Chrome turn to the fallback address. */
const UNANSWERED_SCHEME = 'birding-open-installed';

/**
 * A link Chrome on Android opens in the installed app whose scope holds this page. A plain link or an `https` intent
 * stays in the tab, because the page itself is in that scope; only the fallback address of an intent nothing answers
 * is checked against installed apps alone. When the launch fails, Chrome loads that address in the tab, and its empty
 * fragment keeps the open page and its state.
 */
export function installedAppIntentUrl(pageUrl: string): string {
  const fallback = new URL(pageUrl);
  fallback.hash = '';
  return `intent://open#Intent;scheme=${UNANSWERED_SCHEME};S.browser_fallback_url=${encodeURIComponent(`${fallback.href}#`)};end`;
}

/** Call from a tap: Chrome launches an app on nothing else. */
export function launchInstalledApp(win: Window): void {
  const { location, history } = win;
  // Loading an address the page already shows is a reload, so the empty fragment a failed launch leaves goes first.
  if (location.href.endsWith('#')) history.replaceState(history.state, '', `${location.pathname}${location.search}`);
  location.assign(installedAppIntentUrl(location.href));
}
