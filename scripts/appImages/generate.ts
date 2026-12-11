// Redraws each phone app's PNG icons and iOS splash pictures from its icon.svg and manifest colors in headless Chrome,
// and rewrites the splash links in its index.html. Run with `npm run app-images`. CHROME_PATH names the Chrome to
// drive; the default is `google-chrome` on the PATH.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { launchChrome, type CdpConnection } from '../screenshots/cdp.ts';
import { SPLASH_LINKS_END, SPLASH_LINKS_START, splashLinksBlock, splashPictures } from './appleSplash.ts';

const REPO = join(import.meta.dirname, '..', '..');
const PHONE_APP_FOLDERS = ['apps/birdspotter', 'apps/cbc-scout'];
// Android masks icons to as little as the circle 80 percent across; the glyph shrinks to fit well inside it.
const MASKABLE_GLYPH_SHARE = 0.8;
// About the size Android's launch screen gives the icon.
const SPLASH_ICON_CSS_PX = 128;
// Close to the corner of an iOS home screen icon.
const SPLASH_ICON_CORNER = '22.5%';
const SPLASH_LINKS_INDENT = '    ';
// Chrome's GPU raster anti-aliases the scaled icon a little differently each run; the CPU raster gives the same bytes,
// so a rerun changes only the pictures whose source changed.
const DETERMINISTIC_RASTER = ['--disable-gpu-rasterization'];
const SVG_BACKGROUND = /<rect width="512" height="512" fill="(#[0-9a-fA-F]{6})"\/>/;

class AppImagesError extends Error {
  readonly appFolder: string;

  constructor(appFolder: string, detail: string) {
    super(`app-images: ${appFolder}: ${detail}`);
    this.name = 'AppImagesError';
    this.appFolder = appFolder;
  }
}

interface Picture {
  /** Path under the app's public folder. */
  readonly file: string;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly pixelRatio: number;
  readonly html: string;
}

interface AppLook {
  readonly iconUrl: string;
  readonly iconBackground: string;
  readonly splashBackground: string;
}

function page(background: string, body: string): string {
  return `<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;background:${background}">${body}</body></html>`;
}

function iconPicture(file: string, side: number, look: AppLook, glyphShare = 1): Picture {
  const size = `${glyphShare * 100}vw`;
  const html = page(look.iconBackground, `<img src="${look.iconUrl}" style="width:${size};height:${size}">`);
  return { file, viewportWidth: side, viewportHeight: side, pixelRatio: 1, html };
}

function pictures(look: AppLook): readonly Picture[] {
  const splashIcon = `<img src="${look.iconUrl}" style="width:${SPLASH_ICON_CSS_PX}px;height:${SPLASH_ICON_CSS_PX}px;border-radius:${SPLASH_ICON_CORNER}">`;
  return [
    iconPicture('icon-192.png', 192, look),
    iconPicture('icon-512.png', 512, look),
    iconPicture('apple-touch-icon.png', 180, look),
    iconPicture('icon-maskable-512.png', 512, look, MASKABLE_GLYPH_SHARE),
    ...splashPictures().map((splash) => ({
      file: splash.file,
      viewportWidth: splash.viewportWidth,
      viewportHeight: splash.viewportHeight,
      pixelRatio: splash.screen.pixelRatio,
      html: page(look.splashBackground, splashIcon),
    })),
  ];
}

async function readLook(appFolder: string): Promise<AppLook> {
  const svg = await readFile(join(REPO, appFolder, 'public/icon.svg'), 'utf8');
  const iconBackground = SVG_BACKGROUND.exec(svg)?.[1];
  if (!iconBackground) throw new AppImagesError(appFolder, 'icon.svg has no full-size background rect');
  const manifest: unknown = JSON.parse(await readFile(join(REPO, appFolder, 'public/manifest.webmanifest'), 'utf8'));
  const splashBackground = (manifest as { background_color?: unknown }).background_color;
  if (typeof splashBackground !== 'string') throw new AppImagesError(appFolder, 'manifest has no background_color');
  const iconUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return { iconUrl, iconBackground, splashBackground };
}

async function draw(cdp: CdpConnection, sessionId: string, picture: Picture): Promise<Buffer> {
  await cdp.send(
    'Emulation.setDeviceMetricsOverride',
    {
      width: picture.viewportWidth,
      height: picture.viewportHeight,
      deviceScaleFactor: picture.pixelRatio,
      mobile: false,
    },
    sessionId
  );
  const { frameTree } = (await cdp.send('Page.getFrameTree', {}, sessionId)) as { frameTree: { frame: { id: string } } };
  await cdp.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html: picture.html }, sessionId);
  await cdp.send(
    'Runtime.evaluate',
    { expression: 'Promise.all([...document.images].map((image) => image.decode()))', awaitPromise: true },
    sessionId
  );
  const { data } = (await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId)) as { data: string };
  return Buffer.from(data, 'base64');
}

async function writeSplashLinks(appFolder: string): Promise<void> {
  const path = join(REPO, appFolder, 'index.html');
  const html = await readFile(path, 'utf8');
  const start = html.indexOf(SPLASH_LINKS_START);
  const end = html.indexOf(SPLASH_LINKS_END);
  if (start === -1 || end < start) throw new AppImagesError(appFolder, 'index.html has no splash link markers');
  const lineStart = html.lastIndexOf('\n', start) + 1;
  const block = splashLinksBlock(SPLASH_LINKS_INDENT);
  await writeFile(path, html.slice(0, lineStart) + block + html.slice(end + SPLASH_LINKS_END.length));
}

async function drawApp(cdp: CdpConnection, sessionId: string, appFolder: string): Promise<void> {
  const look = await readLook(appFolder);
  for (const picture of pictures(look)) {
    const path = join(REPO, appFolder, 'public', picture.file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, await draw(cdp, sessionId, picture));
  }
  await writeSplashLinks(appFolder);
  console.log(`wrote ${appFolder} icons, splash pictures, and splash links`);
}

async function main(): Promise<void> {
  const chrome = await launchChrome(process.env.CHROME_PATH ?? 'google-chrome', DETERMINISTIC_RASTER);
  try {
    const { targetId } = (await chrome.cdp.send('Target.createTarget', { url: 'about:blank' })) as { targetId: string };
    const { sessionId } = (await chrome.cdp.send('Target.attachToTarget', { targetId, flatten: true })) as {
      sessionId: string;
    };
    await chrome.cdp.send('Page.enable', {}, sessionId);
    for (const appFolder of PHONE_APP_FOLDERS) await drawApp(chrome.cdp, sessionId, appFolder);
  } finally {
    await chrome.close();
  }
}

await main();
