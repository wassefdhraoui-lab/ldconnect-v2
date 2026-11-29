/**
 * Generates the Open Graph image (wordmark + routing motif) and PNG icons
 * from the self-hosted fonts, using headless Chromium. Run: `npm run assets`.
 */
import { chromium } from 'playwright';
import { readFileSync, existsSync } from 'node:fs';

// Fonts embedded as data URIs: about:blank pages cannot load file:// resources.
const font = (f) => `url(data:font/woff2;base64,${readFileSync(`public/fonts/${f}`).toString('base64')}) format('woff2')`;

const mark = `<svg viewBox="0 0 230 200" width="260" height="226"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C4CAD2"/><stop offset="1" stop-color="#59616B"/></linearGradient><linearGradient id="bl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#43A0EC"/><stop offset="1" stop-color="#1663A8"/></linearGradient></defs><g fill="none" stroke="#2E8BDB" stroke-width="3.5" stroke-linecap="round"><path d="M22 84 H44 V100 H62"/><path d="M12 110 H62"/><path d="M30 136 H46 V122 H62"/><path d="M100 118 H122 V104 H140"/></g><g fill="#2E8BDB"><circle cx="18" cy="84" r="4.5"/><circle cx="8" cy="110" r="4.5"/><circle cx="26" cy="136" r="4.5"/><circle cx="144" cy="104" r="4.5"/></g><path d="M62 26 H98 V138 H154 L132 174 H62 Z" fill="url(#s)"/><path d="M106 26 H140 C190 26 218 60 218 100 C218 140 190 174 140 174 H120 L142 138 C164 138 182 122 182 100 C182 78 164 62 140 62 H106 Z" fill="url(#bl)"/></svg>`;
// Official logo file, when present: replaces the redrawn mark + name in the share image.
const official = existsSync('public/logo.png') ? `data:image/png;base64,${readFileSync('public/logo.png').toString('base64')}` : null;

const css = `
  @font-face { font-family: 'Barlow Condensed'; font-weight: 600; src: ${font('barlow-condensed-latin-600-normal.woff2')}; }
  @font-face { font-family: 'Public Sans'; font-weight: 500; src: ${font('public-sans-latin-500-normal.woff2')}; }
  html, body { margin: 0; }
  body { background: #0B0D10; color: #F4F6F8; font-family: 'Public Sans', sans-serif; }
`;

const og = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${css}
  .card { position: relative; width: 1200px; height: 630px; overflow: hidden; }
  .mark { position: absolute; left: 96px; top: 96px; }
  .wm { position: absolute; left: 320px; top: 140px; font-family: 'Barlow Condensed'; font-weight: 600; font-size: 92px; letter-spacing: 0.1em; line-height: 1; }
  .wm::after { content: ''; position: absolute; left: 4px; bottom: -16px; width: 150px; height: 8px; background: #1E78C8; }
  .sub { position: absolute; left: 100px; top: 360px; font-size: 40px; font-weight: 500; line-height: 1.25; max-width: 640px; }
  .loc { position: absolute; left: 100px; top: 500px; font-size: 26px; color: #C3C9D1; letter-spacing: 0.04em; text-transform: uppercase; }
  svg.motif { position: absolute; right: 0; top: 0; }
  .mark { width: 200px; } .mark svg { width: 200px; height: auto; display: block; }
</style></head><body><div class="card">
  ${official ? `<img src="${official}" style="position:absolute;left:80px;top:60px;height:280px;width:auto">` : `<div class="mark">${mark}</div><div class="wm">LD CONNECT</div>`}
  <div class="sub">Fibre optique, réseaux<br>et sécurité électronique.</div>
  <div class="loc">Nice</div>
  <svg class="motif" width="320" height="630" viewBox="80 0 320 630" fill="none" stroke-width="5" stroke-linecap="square">
    <path d="M400 80 H240 V240 H60" stroke="#3A434D"/>
    <path d="M400 170 H300 V400 H140 V560" stroke="#F4F6F8"/>
    <path d="M400 300 H200 V470 H60" stroke="#1E78C8"/>
    <rect x="48" y="228" width="24" height="24" fill="#3A434D" stroke="none"/>
    <circle cx="60" cy="470" r="12" fill="#0B0D10" stroke="#1E78C8"/>
    <circle cx="140" cy="568" r="12" fill="#0B0D10" stroke="#F4F6F8"/>
  </svg>
</div></body></html>`;

const icon = (size) => `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}.i{width:${size}px;height:${size}px;background:#0F1419;display:grid;place-items:center}.i svg{width:${size*0.78}px;height:auto}</style></head><body><div class="i">${mark.replace('width="260" height="226"','')}</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });

await page.setContent(og);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: 'public/og.png', clip: { x: 0, y: 0, width: 1200, height: 630 } });
console.log('public/og.png');

// Icons are built from the official mark by scripts/icons-from-logo.mjs.
await browser.close();
