import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { splashLinksBlock, splashPictures } from '../scripts/appImages/appleSplash.ts';
import { isOpaque, readPngHeader } from './pngHeader.ts';

const REPO = join(import.meta.dirname, '..');
const PHONE_APP_FOLDERS = ['apps/birdspotter', 'apps/cbc-scout'];
// iOS draws a transparent home screen icon on black, and wants 180 by 180 on current iPhones.
const APPLE_TOUCH_ICON_PX = 180;
// Chrome's install check needs a 192 and a 512 icon; Android picks its launch screen icon from these.
const REQUIRED_ICON_SIDES = [192, 512];
// Vite adds the app's base to a root-relative href, so these resolve under the deployed address.
const ROOT_RELATIVE_HREF = /\shref="\/([^"]+)"/g;

interface ManifestIcon {
  readonly src: string;
  readonly sizes: string;
  readonly type: string;
  readonly purpose?: string;
}

function readIcons(appFolder: string): readonly ManifestIcon[] {
  const manifest = JSON.parse(readFileSync(join(REPO, appFolder, 'public/manifest.webmanifest'), 'utf8')) as {
    icons?: ManifestIcon[];
  };
  return manifest.icons ?? [];
}

function purposes(icon: ManifestIcon): readonly string[] {
  return (icon.purpose ?? 'any').split(' ');
}

for (const appFolder of PHONE_APP_FOLDERS) {
  const publicFolder = join(REPO, appFolder, 'public');
  const html = readFileSync(join(REPO, appFolder, 'index.html'), 'utf8');

  test(`${appFolder}/index.html links only files its public folder holds`, () => {
    const hrefs = [...html.matchAll(ROOT_RELATIVE_HREF)].map(([, path]) => path);

    assert.ok(hrefs.includes('manifest.webmanifest'));
    for (const path of hrefs) assert.ok(existsSync(join(publicFolder, path)), `${path} is missing`);
  });

  test(`${appFolder} links an opaque 180 by 180 apple-touch-icon`, () => {
    const href = /<link rel="apple-touch-icon" sizes="180x180" href="\/([^"]+)"/.exec(html)?.[1];
    assert.ok(href, 'no 180x180 apple-touch-icon link');
    const png = readPngHeader(join(publicFolder, href));

    assert.equal(png.width, APPLE_TOUCH_ICON_PX);
    assert.equal(png.height, APPLE_TOUCH_ICON_PX);
    assert.ok(isOpaque(png), `${href} has alpha`);
  });

  test(`${appFolder}/index.html has the splash links npm run app-images writes`, () => {
    assert.ok(html.includes(splashLinksBlock('    ')), 'rerun npm run app-images');
  });

  test(`${appFolder} has an opaque splash picture the size of each screen it names`, () => {
    for (const splash of splashPictures()) {
      const png = readPngHeader(join(publicFolder, splash.file));

      assert.equal(png.width, splash.viewportWidth * splash.screen.pixelRatio, splash.file);
      assert.equal(png.height, splash.viewportHeight * splash.screen.pixelRatio, splash.file);
      assert.ok(isOpaque(png), `${splash.file} has alpha`);
    }
  });

  test(`${appFolder} manifest icons match their files and include a separate maskable one`, () => {
    const icons = readIcons(appFolder);
    const pngIcons = icons.filter((icon) => icon.type === 'image/png');

    for (const icon of pngIcons) {
      const png = readPngHeader(join(publicFolder, icon.src));
      assert.equal(icon.sizes, `${png.width}x${png.height}`, `${icon.src} sizes`);
    }
    for (const side of REQUIRED_ICON_SIDES) {
      const sizes = `${side}x${side}`;
      assert.ok(pngIcons.some((icon) => icon.sizes === sizes && purposes(icon).includes('any')), `no ${sizes} icon`);
    }
    const maskable = icons.filter((icon) => purposes(icon).includes('maskable'));
    assert.ok(maskable.length > 0, 'no maskable icon');
    const unmaskedFiles = new Set(icons.filter((icon) => purposes(icon).includes('any')).map((icon) => icon.src));
    // A full-bleed icon drawn for no mask loses its edges to the mask; one drawn for the mask looks shrunk without it.
    for (const icon of maskable) assert.ok(!unmaskedFiles.has(icon.src), `${icon.src} is also used unmasked`);
  });
}

test('every splash picture has its own file name', () => {
  const files = splashPictures().map((splash) => splash.file);

  assert.equal(new Set(files).size, files.length);
});
