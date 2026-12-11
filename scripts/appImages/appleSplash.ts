// iOS ignores the manifest for a launch screen and shows only an apple-touch-startup-image whose media query matches the
// screen exactly, so each screen size gets its own picture, in each orientation.

export interface AppleScreen {
  /** Portrait width in CSS pixels; iOS reports device-width in portrait whichever way the phone is held. */
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
}

export type Orientation = 'portrait' | 'landscape';

export interface SplashPicture {
  readonly screen: AppleScreen;
  readonly orientation: Orientation;
  /** Path under the app's public folder. */
  readonly file: string;
  /** Viewport in CSS pixels as the picture is drawn. */
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

// Screens of the iPhones and iPads that run iOS 26 and iPadOS 26.
export const APPLE_SCREENS: readonly AppleScreen[] = [
  { width: 440, height: 956, pixelRatio: 3 }, // iPhone 16 Pro Max, 17 Pro Max
  { width: 430, height: 932, pixelRatio: 3 }, // iPhone 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  { width: 428, height: 926, pixelRatio: 3 }, // iPhone 12 Pro Max, 13 Pro Max, 14 Plus
  { width: 420, height: 912, pixelRatio: 3 }, // iPhone Air
  { width: 414, height: 896, pixelRatio: 3 }, // iPhone 11 Pro Max
  { width: 414, height: 896, pixelRatio: 2 }, // iPhone 11
  { width: 402, height: 874, pixelRatio: 3 }, // iPhone 16 Pro, 17, 17 Pro
  { width: 393, height: 852, pixelRatio: 3 }, // iPhone 14 Pro, 15, 15 Pro, 16
  { width: 390, height: 844, pixelRatio: 3 }, // iPhone 12, 12 Pro, 13, 13 Pro, 14, 16e
  { width: 375, height: 812, pixelRatio: 3 }, // iPhone 11 Pro, 12 mini, 13 mini
  { width: 375, height: 667, pixelRatio: 2 }, // iPhone SE (2nd and 3rd generation)
  { width: 1032, height: 1376, pixelRatio: 2 }, // iPad Pro 13-inch (M4 and later)
  { width: 1024, height: 1366, pixelRatio: 2 }, // iPad Pro 12.9-inch, iPad Air 13-inch
  { width: 834, height: 1210, pixelRatio: 2 }, // iPad Pro 11-inch (M4 and later)
  { width: 834, height: 1194, pixelRatio: 2 }, // iPad Pro 11-inch (1st to 4th generation)
  { width: 834, height: 1112, pixelRatio: 2 }, // iPad Air (3rd generation)
  { width: 820, height: 1180, pixelRatio: 2 }, // iPad Air 10.9-inch and 11-inch, iPad (10th generation and A16)
  { width: 810, height: 1080, pixelRatio: 2 }, // iPad (8th and 9th generation)
  { width: 768, height: 1024, pixelRatio: 2 }, // iPad mini (5th generation)
  { width: 744, height: 1133, pixelRatio: 2 }, // iPad mini (6th generation and A17 Pro)
];

const ORIENTATIONS: readonly Orientation[] = ['portrait', 'landscape'];

export const SPLASH_LINKS_START = '<!-- Splash links: written by npm run app-images from scripts/appImages/appleSplash.ts -->';
export const SPLASH_LINKS_END = '<!-- End of splash links -->';

export function splashPictures(): readonly SplashPicture[] {
  return APPLE_SCREENS.flatMap((screen) =>
    ORIENTATIONS.map((orientation) => {
      const isPortrait = orientation === 'portrait';
      const viewportWidth = isPortrait ? screen.width : screen.height;
      const viewportHeight = isPortrait ? screen.height : screen.width;
      const pixelWidth = viewportWidth * screen.pixelRatio;
      const pixelHeight = viewportHeight * screen.pixelRatio;
      return { screen, orientation, file: `splash/${pixelWidth}x${pixelHeight}.png`, viewportWidth, viewportHeight };
    })
  );
}

function splashMedia({ screen, orientation }: SplashPicture): string {
  return [
    'screen',
    `(device-width: ${screen.width}px)`,
    `(device-height: ${screen.height}px)`,
    `(-webkit-device-pixel-ratio: ${screen.pixelRatio})`,
    `(orientation: ${orientation})`,
  ].join(' and ');
}

/** @returns the splash link block for index.html, markers included, each line indented by `indent` */
export function splashLinksBlock(indent: string): string {
  const links = splashPictures().map(
    (picture) => `<link rel="apple-touch-startup-image" media="${splashMedia(picture)}" href="/${picture.file}" />`
  );
  return [SPLASH_LINKS_START, ...links, SPLASH_LINKS_END].map((line) => `${indent}${line}`).join('\n');
}
