import { isAppleMobile } from './installOffer.ts';

/** A short line to show, and the steps that fix it when the person can fix it. */
export interface LocationProblem {
  readonly text: string;
  readonly steps: string | null;
}

export const LOCATION_UNAVAILABLE: LocationProblem = { text: "Can't find your location. Still trying.", steps: null };

/** @returns how to allow location on this kind of device */
export function allowLocationSteps(appName: string, userAgent: string, maxTouchPoints: number): string {
  if (isAppleMobile(userAgent, maxTouchPoints)) {
    return (
      'Open the Settings app, tap Privacy & Security, then Location Services. ' +
      'Turn Location Services on, tap Safari Websites, and pick While Using the App. ' +
      `Then close and reopen ${appName}.`
    );
  }
  if (/Android/.test(userAgent)) {
    return (
      'Make sure Location is on in your quick settings. ' +
      'Then open Chrome, tap the menu, then Settings, Site settings, Location, and allow this site. ' +
      `Then close and reopen ${appName}.`
    );
  }
  return 'Allow location for this site in your browser settings, then reload the page.';
}

/** @returns that location is off, with how to allow it on this kind of device */
export function locationDeniedProblem(appName: string, userAgent: string, maxTouchPoints: number): LocationProblem {
  return { text: 'Location is off.', steps: allowLocationSteps(appName, userAgent, maxTouchPoints) };
}
