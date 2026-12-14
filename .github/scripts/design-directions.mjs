// Renders the direction artboards a designer drew (*.dc.html) to PNG in their default state, at their $preview size.
// Usage: PLAYWRIGHT_DIR=<dir with playwright> node design-directions.mjs <homeowner|revenue> <directions dir> <out dir>
// The app's stylesheets are copied next to the files, so a direction links home.css, entry.css or revenue.css like a real artboard.
// Fails naming the file when one does not render, as shootArtboard does.
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PHONE_CSS, shootArtboard } from "./artboards.mjs";

const { parts } = createRequire(import.meta.url)("./dc-runtime.js");
const FALLBACK_VIEWPORT = { width: 390, height: 844 };

/** The PNG a direction file is published as. */
export const pngName = (file) => file.replace(/\.dc\.html$/, ".png");

/** The direction files of a directory, in name order. */
export const directionFiles = (names) => names.filter((n) => n.endsWith(".dc.html")).sort();

async function main([app, dir, out]) {
  if (!PHONE_CSS[app]) throw new Error(`unknown app "${app}": use homeowner or revenue`);
  const files = directionFiles(readdirSync(dir));
  if (!files.length) throw new Error(`${dir}: no *.dc.html direction found`);
  const work = mkdtempSync(join(tmpdir(), "directions-"));
  const appDir = join("docs/design", app);
  for (const name of readdirSync(appDir)) if (/\.(css|js)$/.test(name)) copyFileSync(join(appDir, name), join(work, name));
  for (const name of files) copyFileSync(join(dir, name), join(work, name));
  mkdirSync(out, { recursive: true });
  const { chromium } = createRequire(join(process.env.PLAYWRIGHT_DIR, "noop.js"))("playwright");
  const browser = await chromium.launch();
  const context = await browser.newContext({ locale: "pt-BR", colorScheme: "dark", reducedMotion: "reduce", deviceScaleFactor: 1 });
  try {
    for (const name of files) {
      const viewport = parts(readFileSync(join(work, name), "utf8")).declared.$preview ?? (console.error(`${name}: no $preview size, using 390 x 844`), FALLBACK_VIEWPORT);
      await shootArtboard(await context.newPage(), work, name, viewport, join(out, pngName(name)), viewport.width < 600 ? PHONE_CSS[app] : "");
      console.log(join(out, pngName(name)));
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === import.meta.filename) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
