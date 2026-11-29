/**
 * Builds the site icons from the official mark supplied by the company
 * (public/site-icon.png, transparent). Nothing is redrawn.
 * - favicon-32.png and icon-512.png keep the transparent background.
 * - apple-touch-icon.png gets the logo's black background (iOS ignores transparency).
 * Run: node scripts/icons-from-logo.mjs
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const src = `data:image/png;base64,${readFileSync('public/site-icon.png').toString('base64')}`;

const page = (size, bg) => `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;background:transparent}
  .i{width:${size}px;height:${size}px;background:${bg};display:grid;place-items:center;${bg === 'transparent' ? '' : 'border-radius:0'}}
  .i img{width:${size * 0.92}px;height:auto;display:block}
</style></head><body><div class="i"><img src="${src}"></div></body></html>`;

const browser = await chromium.launch();
const p = await browser.newPage({ deviceScaleFactor: 1 });
for (const [size, file, bg] of [[32, 'favicon-32.png', 'transparent'], [180, 'apple-touch-icon.png', '#050608'], [512, 'icon-512.png', 'transparent']]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(page(size, bg));
  await p.waitForTimeout(150);
  await p.screenshot({ path: `public/${file}`, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log(`public/${file}`);
}
await browser.close();
