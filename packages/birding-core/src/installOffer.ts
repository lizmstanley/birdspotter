export type InstallOffer = 'install-button' | 'open-installed' | 'ios-steps' | 'none';

export interface InstallContext {
  readonly isRunningInstalled: boolean;
  readonly hasInstallPrompt: boolean;
  /** True when the app was installed from this page since it loaded. */
  readonly isJustInstalled: boolean;
  readonly userAgent: string;
  readonly maxTouchPoints: number;
}

export function isAppleMobile(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS Safari reports a Mac user agent; only the touch screen tells it apart.
  return userAgent.includes('Macintosh') && maxTouchPoints > 1;
}

/**
 * Picks what the install bar shows: Chrome's own prompt, the way to the app just installed, the iOS share-sheet
 * steps, or nothing. Desktop Chrome opens an app itself once it installs it, so only Android is shown the way.
 */
export function chooseInstallOffer(context: InstallContext): InstallOffer {
  if (context.isRunningInstalled) return 'none';
  if (context.hasInstallPrompt) return 'install-button';
  if (context.isJustInstalled && context.userAgent.includes('Android')) return 'open-installed';
  if (isAppleMobile(context.userAgent, context.maxTouchPoints)) return 'ios-steps';
  return 'none';
}

/**
 * True in an iPhone or iPad browser tab. iOS gives a Home Screen app its own storage, apart from every browser, so
 * of what this tab saves only cookies reach the app, copied once when it is added. Android and desktop installed apps share the browser's storage.
 */
export function hasStorageApartFromInstalledApp(win: Window): boolean {
  return !isRunningInstalled(win) && isAppleMobile(win.navigator.userAgent, win.navigator.maxTouchPoints);
}

/** True in an app opened from the Home Screen on iPhone or iPad. */
export function isInstalledAppleApp(win: Window): boolean {
  return isRunningInstalled(win) && isAppleMobile(win.navigator.userAgent, win.navigator.maxTouchPoints);
}

/** True when opened from the home screen rather than a browser tab. */
export function isRunningInstalled(win: Window): boolean {
  if (win.matchMedia('(display-mode: standalone)').matches) return true;
  // iOS Safari reports home-screen launches only through this non-standard flag.
  return (win.navigator as Navigator & { standalone?: boolean }).standalone === true;
}
