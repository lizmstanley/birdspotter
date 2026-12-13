/**
 * The steps to add an app to the Home Screen on iPhone and iPad. They name no iOS version: each step covers both
 * the toolbar with Share on it and the one that hides Share behind •••.
 * @param appName the app's name as the Home Screen shows it
 * @param afterInstall the app's own sentences on what the installed app holds and what to enter again in it
 * @returns one string per numbered step
 */
export function appleInstallSteps(appName: string, afterInstall: string): readonly string[] {
  return [
    'Tap Share. In Safari, if Share is not on the toolbar, tap ••• by the address bar, then Share. ' +
      'In Chrome or another browser, Share is by the address bar or in the browser menu.',
    'If Add to Home Screen is not in the list, tap View More or scroll down.',
    'Tap Add to Home Screen. If Open as Web App shows, leave it on. Then tap Add.',
    `Close this tab and open ${appName} from the Home Screen. It keeps its own storage, apart from this browser. ${afterInstall}`,
  ];
}
