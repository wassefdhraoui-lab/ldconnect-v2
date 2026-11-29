/**
 * End-to-end checks against the built site (`npm run build` first).
 * Starts a local SMTP catcher and the Node server, then drives Chromium.
 * Run: `npm test`. Screenshots go to ./.test-output/.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { build } from 'astro';
import { setTimeout as sleep } from 'node:timers/promises';
import { SMTPServer } from 'smtp-server';
import { chromium } from 'playwright';
import { googleReviewLink } from '../src/config/reviews.ts';

const PORT = Number(process.env.LDCONNECT_TEST_PORT ?? 4510);
const SMTP_PORT = Number(process.env.LDCONNECT_TEST_SMTP_PORT ?? 2525);
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = '.test-output/frontend-restored';
mkdirSync(OUT, { recursive: true });

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`); if (!cond) failures++; };

/**
 * The build bakes .env into the prerendered pages, so the checks must judge the
 * site against the same settings the build used, not against an empty process
 * env. Read here (not via --env-file) so `npm test` works however it is invoked.
 */
const dotenv = {};
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (m) dotenv[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
}
/** Numbers published by this build, in E.164 form. Empty = none configured. */
const publicSetting = (key) => (process.env[key] ?? dotenv[key] ?? '').trim();
const publishedPhones = [publicSetting('PUBLIC_PHONE'), publicSetting('PUBLIC_PHONE_2')].filter(Boolean);
const publishedEmail = publicSetting('PUBLIC_EMAIL');

// ---- SMTP catcher ----------------------------------------------------------
const received = [];
let smtp = new SMTPServer({
  authOptional: true, disabledCommands: ['STARTTLS'],
  onData(stream, _session, cb) { let buf = ''; stream.on('data', (d) => (buf += d)); stream.on('end', () => { received.push(buf); cb(); }); },
});
await new Promise((r) => smtp.listen(SMTP_PORT, '127.0.0.1', r));

// ---- Site server -----------------------------------------------------------
const env = {
  ...process.env, HOST: '127.0.0.1', PORT: String(PORT),
  CONTACT_TO: 'test@localhost', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(SMTP_PORT), SMTP_SECURE: 'false',
  SMTP_USER: '', SMTP_PASS: '', CUSTOMER_OUTBOX_ENABLED: 'false', APPS_SCRIPT_WEBHOOK_URL: '', GOOGLE_REVIEW_URL: '',
  MAIL_FROM: 'site@localhost', FORM_SECRET: 'test-secret-0123456789abcdef0123456789',
  DEPLOY_ENV: 'preview',
  PUBLIC_PHONE: publicSetting('PUBLIC_PHONE'), PUBLIC_PHONE_2: publicSetting('PUBLIC_PHONE_2'),
  PUBLIC_PHONE_DISPLAY: publicSetting('PUBLIC_PHONE_DISPLAY'), PUBLIC_PHONE_2_DISPLAY: publicSetting('PUBLIC_PHONE_2_DISPLAY'),
  PUBLIC_PHONE_NAME: publicSetting('PUBLIC_PHONE_NAME'), PUBLIC_PHONE_2_NAME: publicSetting('PUBLIC_PHONE_2_NAME'),
  PUBLIC_EMAIL: publishedEmail,
};
const server = spawn(process.execPath, ['dist/server/entry.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
server.stderr.on('data', (d) => { const s = String(d); if (!s.includes('[contact]')) process.stderr.write(s); });

async function waitForServer(child, url) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(url);
      if (response.ok && child.exitCode === null) return;
    } catch {
      // The child can take a moment to start listening.
    }
    await sleep(200);
  }
  throw new Error('The test server did not start at ' + url);
}

let browser;
try {
  await waitForServer(server, BASE + '/');
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  // ---- Pages & link crawl --------------------------------------------------
  console.log('\nPages et liens');
  const pages = ['/', '/fibre-optique', '/reseaux-cablage', '/videosurveillance', '/alarme-securite', '/maintenance-depannage', '/entreprise', '/contact', '/mentions-legales', '/confidentialite'];
  const seen = new Set();
  for (const p of pages) {
    const res = await fetch(BASE + p);
    const html = await res.text();
    ok(res.status === 200, `${p} → ${res.status}`);
    ok((html.match(/<h1[\s>]/g) || []).length === 1, `${p} : un seul H1`);
    ok(html.includes('<meta name="robots" content="noindex, nofollow"'), `${p} : noindex en prévisualisation`);
    for (const m of html.matchAll(/href="(\/[^"#]*)(#[^"]*)?"/g)) seen.add(m[1].replaceAll('&amp;', '&'));
  }
  for (const href of [...seen].filter((h) => !h.startsWith('/api/'))) {
    const res = await fetch(BASE + href, { method: 'GET' });
    ok(res.status === 200, `lien interne ${href} → ${res.status}`);
  }
  const nf = await fetch(BASE + '/page-inexistante');
  ok(nf.status === 404 && (await nf.text()).includes('Cette page est introuvable.'), '404 : statut et texte');
  const robots = await (await fetch(BASE + '/robots.txt')).text();
  ok(robots.includes('Disallow: /'), 'robots.txt bloque en prévisualisation');
  {
    // Nothing may be published that is not configured, in either direction.
    const html = await (await fetch(BASE + '/')).text();
    const tels = [...html.matchAll(/href="tel:([^"]+)"/g)].map((m) => m[1]);
    const mails = [...html.matchAll(/href="mailto:([^"]+)"/g)].map((m) => m[1]);
    if (publishedPhones.length === 0 && !publishedEmail) {
      ok(tels.length === 0 && mails.length === 0, 'aucun bouton tel:/mailto: sans coordonnées vérifiées');
    } else {
      const stray = [...tels.filter((t) => !publishedPhones.includes(t)), ...mails.filter((e) => e !== publishedEmail)];
      ok(stray.length === 0, `liens tel:/mailto: limités aux coordonnées configurées${stray.length ? ` (inattendu : ${stray.join(', ')})` : ''}`);
    }
  }
  const home = await (await fetch(BASE + '/')).text();
  const contact = await (await fetch(BASE + '/contact')).text();
  ok(![home, contact].some(html => /\bid="reviews-h"/.test(html)),
    'aucun avis ni bouton Google sans lien configuré');
  ok(googleReviewLink() === null && googleReviewLink('https://maps.app.goo.gl/example') === null &&
    googleReviewLink('https://g.page.example.test/r/test/review') === null, 'formats Google non directs ignorés');
  ok(!/(partenaire de confiance|sur mesure|expertise à votre service|tranquillité d.esprit|leader|premium)/i.test(home), 'vocabulaire interdit absent (accueil)');

  // ---- Desktop navigation --------------------------------------------------
  console.log('\nNavigation bureau (1440)');
  const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await desk.goto(BASE + '/fibre-optique');
  ok(await desk.evaluate(() => document.fonts.check('600 20px "Barlow Condensed"') && document.fonts.check('400 16px "Public Sans"')), 'polices auto-hébergées chargées');
  const toggle = desk.locator('#toggle-expertises');
  await toggle.click();
  ok(await desk.locator('#menu-expertises').isVisible(), 'menu Expertises s’ouvre au clic');
  ok((await desk.locator('#menu-expertises a[aria-current="page"]').textContent())?.includes('Fibre optique'), 'page courante marquée dans le menu');
  await desk.keyboard.press('Escape');
  await desk.locator('#menu-expertises').waitFor({ state: 'hidden' });
  ok(await desk.locator('#menu-expertises').isHidden(), 'Escape ferme le menu');
  ok(await desk.evaluate(() => document.activeElement?.id === 'toggle-expertises'), 'focus rendu au bouton Expertises');
  await desk.keyboard.press('ArrowDown');
  ok(await desk.evaluate(() => document.activeElement?.closest('#menu-expertises') !== null), 'flèche bas ouvre et place le focus dans le menu');
  await desk.keyboard.press('Escape');
  await desk.locator('.site-header__cta').click();
  ok(desk.url().endsWith('/contact'), 'bouton « Demander un devis » mène au contact');
  ok(await desk.locator('.mobile-cta').count() === 0, 'pas de barre mobile sur la page contact');
  await desk.goto(BASE + '/');
  ok(await desk.locator('.svc-row__num').count() === 5 &&
     await desk.locator('.hero__visual svg').isVisible(), 'accueil : numéros, illustration et prestations de la version déployée');
  await desk.close();

  // ---- Mobile navigation ---------------------------------------------------
  console.log('\nNavigation mobile (390)');
  const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await mob.goto(BASE + '/videosurveillance');
  ok(await mob.locator('.mobile-cta').isVisible(), 'barre « Demander un devis » visible sur page service');
  const callBtn = mob.locator('.mobile-cta a:has-text("Appeler")');
  if (publishedPhones.length === 0) {
    ok(await callBtn.count() === 0, 'pas de bouton Appeler sans numéro vérifié');
  } else {
    // Single slot: it must dial the primary line, never the secondary one.
    ok(await callBtn.getAttribute('href') === `tel:${publishedPhones[0]}`, 'bouton Appeler mobile : numéro principal');
  }
  ok(await mob.locator('#menu-open').isVisible(), 'bouton « Menu » visible');
  await mob.locator('#menu-open').tap();
  ok(await mob.locator('#mobile-menu').isVisible(), 'panneau mobile ouvert');
  ok(await mob.evaluate(() => document.activeElement?.id === 'menu-close'), 'focus sur « Fermer »');
  ok(await mob.locator('#mobile-menu a[aria-current="page"]').count() === 1, 'page courante marquée dans le panneau');
  await mob.keyboard.press('Escape');
  ok(await mob.locator('#mobile-menu').isHidden(), 'Escape ferme le panneau');
  ok(await mob.evaluate(() => document.activeElement?.id === 'menu-open'), 'focus rendu au bouton Menu');
  await mob.locator('.mobile-cta a').first().click();
  await mob.waitForURL(/\/contact/, { waitUntil: 'domcontentloaded' });
  ok(mob.url().includes('/contact?besoin=videosurveillance'), 'barre mobile préselectionne le service');
  ok(await mob.locator('input[name="besoin"][value="videosurveillance"]').isChecked(), 'service préselectionné dans le formulaire');
  await mob.close();

  // ---- Responsive layouts --------------------------------------------------
  console.log('\nMises en page (320 / 390 / 768 / 1024 / 1440)');
  for (const w of [320, 390, 768, 1024, 1440]) {
    const p = await browser.newPage({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
    for (const path of [...pages, '/page-inexistante']) {
      await p.goto(BASE + path);
      const layout = await p.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ink: getComputedStyle(document.documentElement).getPropertyValue('--c-ink').trim().toLowerCase(),
      }));
      ok(layout.overflow <= 0 && layout.ink === '#0f1419',
        `${w}px ${path} : palette d’origine, débordement horizontal ${layout.overflow}px`);
      if (pages.slice(0, 7).includes(path) && [390, 1440].includes(w)) {
        await p.screenshot({ path: `${OUT}/${w}${path === '/' ? '-accueil' : path.replace('/', '-')}.png`, fullPage: true });
      }
    }
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.goto(BASE + '/confidentialite');
    await p.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    const headerPosition = await p.locator('.site-header').evaluate((header) => getComputedStyle(header).position);
    ok(headerPosition === 'relative' && await p.evaluate(() => window.scrollY > 0),
      `${w}px : navigation d’origine dans le flux de la page`);
    await p.close();
  }

  // Exercise the native new-tab behavior with an intercepted test destination.
  const reference = 'https://g.page/r/local-test-fixture/review';
  const reviewBase = 'http://127.0.0.1:' + (PORT + 1);
  const reviewServer = spawn(process.execPath, ['dist/server/entry.mjs'], {
    env: { ...env, PORT: String(PORT + 1), GOOGLE_REVIEW_URL: reference }, stdio: 'ignore',
  });
  try {
    await waitForServer(reviewServer, reviewBase + '/contact');
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 768 });
      await page.context().route(reference, route => route.fulfill({ body: 'Local test fixture' }));
      await page.goto(reviewBase + '/contact');
      const link = page.locator('.reviews__google');
      const [target] = await Promise.all([page.waitForEvent('popup'), link.click()]);
      await target.waitForURL(reference);
      ok(await link.getAttribute('rel') === 'noopener noreferrer' && page.url() === reviewBase + '/contact' &&
        await page.locator('.reviews__viewport').count() === 0, `${width}px : lien Google seul, ouvert dans un nouvel onglet`);
      await page.close();
    }
  } finally {
    reviewServer.kill();
  }

  // Compile a test-only Astro route outside src/pages and serve its static files in Playwright.
  const fixtureRoot = resolve(OUT, 'reviews-fixture');
  await build({
    configFile: false,
    srcDir: './scripts/fixtures/reviews',
    outDir: fixtureRoot,
    logLevel: 'silent',
  });
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 768 });
    await page.route('http://reviews-fixture.test/**', (route) => {
      const { pathname } = new URL(route.request().url());
      const file = resolve(fixtureRoot, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(fixtureRoot + sep)) return route.abort();
      return route.fulfill({ path: file });
    });
    await page.goto('http://reviews-fixture.test/');
    const strip = page.locator('.reviews__viewport');
    const track = strip.locator('.reviews__track');
    const animation = () => track.evaluate((element) => getComputedStyle(element).animationPlayState);
    ok(await strip.locator('.reviews__group').first().locator('.review').count() === 6, `${width}px : avis et attribution rendus avec le composant d’origine`);
    ok(await strip.locator('.reviews__group[aria-hidden="true"]').count() === 1, `${width}px : copie masquée aux lecteurs d’écran`);
    ok(await animation() === 'running', `${width}px : défilement animé`);
    await strip.hover();
    ok(await animation() === 'paused', `${width}px : pause au survol`);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    ok(await strip.locator('.reviews__group[aria-hidden="true"]').isHidden() &&
      await track.evaluate((element) => getComputedStyle(element).animationName === 'none'),
    `${width}px : mouvement réduit sans copie animée`);
    await page.close();
  }

  // ---- Form ------------------------------------------------------------------
  console.log('\nFormulaire');
  const f = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await f.goto(BASE + '/contact?besoin=maintenance-depannage&type=depannage');
  ok((await f.locator('h1').textContent())?.includes('Décrivez votre besoin.') &&
    await f.locator('#f-message, #f-nom, #submit-btn').count() === 3 &&
    await f.locator('[data-quote-step]').count() === 0, 'formulaire d’origine sur une seule page');
  ok(await f.locator('input[name="besoin"][value="maintenance-depannage"]').isChecked(), 'préselection besoin depuis l’accueil');
  ok(await f.locator('input[name="type"][value="depannage"]').isChecked(), 'préselection type « dépannage »');
  ok(await f.locator('#w-email').isHidden() && await f.locator('#w-telephone').isHidden(), 'champs de contact masqués avant le choix');

  await f.locator('#submit-btn').click();
  const errCount = await f.locator('.field__error:not(:empty)').count();
  ok(errCount >= 4, `erreurs en ligne affichées (${errCount})`);
  ok(await f.evaluate(() => document.activeElement?.id === 'form-status'), 'focus déplacé sur le résumé des erreurs');
  ok((await f.locator('#form-status').textContent())?.includes('erreurs'), 'résumé des erreurs en français');

  await f.locator('#form-status a[href="#f-commune"]').click();
  ok(await f.evaluate(() => document.activeElement?.id === 'f-commune'), 'lien d’erreur place le focus sur le champ');
  await f.locator('input[name="besoin"][value="fibre-optique"]').check();
  ok(await f.locator('input[name="besoin"][value="fibre-optique"]').isChecked(), 'le visiteur peut changer le service');
  await f.locator('#f-profil').selectOption('entreprise');
  ok(await f.locator('#w-entreprise').isVisible(), 'champ Entreprise affiché quand pertinent');
  await f.fill('#f-entreprise', 'Copro Test');
  await f.fill('#f-commune', '06000');
  await f.fill('#f-message', 'La fibre a été coupée dans le garage lors de travaux, plus de connexion depuis lundi.');
  await f.fill('#f-nom', 'Test Visiteur');
  await f.locator('input[name="contactMode"][value="email"]').check();
  ok(await f.locator('#w-email').isVisible() && await f.locator('#w-telephone').isHidden(), 'seul le champ e-mail est affiché');
  await f.fill('#f-email', 'pas-un-email');
  await sleep(2600); // The signed form token has a minimum age.
  await f.locator('#submit-btn').click();
  await f.waitForSelector('#e-email:not(:empty)');
  ok((await f.locator('#e-email').textContent())?.includes('ne semble pas valide'), 'validation serveur : e-mail invalide (422)');
  ok((await f.inputValue('#f-message')).length > 20, 'données conservées après erreur');

  await f.fill('#f-email', 'visiteur@example.com');
  // Attachments: a PNG and a PDF, plus a rejected file type.
  const png = await f.screenshot({ clip: { x: 0, y: 0, width: 40, height: 40 } });
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  await f.setInputFiles('#f-fichiers-input', [{ name: 'faux.exe', mimeType: 'image/png', buffer: Buffer.from('MZ' + 'x'.repeat(64)) }]);
  await f.locator('#submit-btn').click();
  await f.waitForSelector('#e-fichiers:not(:empty)');
  ok((await f.locator('#e-fichiers').textContent())?.includes('Seuls les fichiers'), 'pièce jointe : type refusé par la signature du fichier (serveur)');
  await f.setInputFiles('#f-fichiers-input', [{ name: 'boîtier fibre.png', mimeType: 'image/png', buffer: png }, { name: 'plan.pdf', mimeType: 'application/pdf', buffer: pdf }]);
  ok(await f.locator('#file-list li').count() === 2, 'pièces jointes listées sous le champ');
  const before = received.length;
  await f.locator('#submit-btn').evaluate((button) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error('Missing submit button');
    button.click();
    button.click();
  });
  ok(await f.locator('#submit-btn:has-text("Envoi en cours"), #form-success').count() === 1, 'état de chargement « Envoi en cours… »');
  await f.waitForSelector('#form-success', { timeout: 10000 });
  await sleep(300);
  ok(received.length === before + 1, `un seul e-mail reçu (${received.length - before})`);
  const mail = received[received.length - 1] || '';
  ok(/visiteur@example\.com/.test(mail) && /06000/.test(mail) && /Copro Test/.test(mail) && /Fibre optique/.test(mail), 'e-mail contient les champs saisis');
  ok(/Reply-To: visiteur@example\.com/i.test(mail), 'Reply-To renseigné');
  ok(/Content-Type: image\/png/i.test(mail) && /Content-Type: application\/pdf/i.test(mail) && /2-plan\.pdf/.test(mail), 'e-mail contient les deux pièces jointes (PNG + PDF)');
  ok(/From: (=\?UTF-8\?.*\?=|"?Site LDCONNECT"?) <site@localhost>/i.test(mail), 'expéditeur affiché « Site LDCONNECT »');
  ok((await f.locator('#form-success').textContent())?.includes('Votre demande a bien été envoyée.'), 'message de succès affiché après acceptation serveur');
  ok(await f.evaluate(() => { try { return localStorage.length === 0 && sessionStorage.length === 0; } catch { return true; } }), 'aucune donnée en stockage navigateur');

  // ---- Failure path: SMTP down -------------------------------------------
  await new Promise((r) => smtp.close(r));
  await f.goto(BASE + '/contact');
  await f.locator('input[name="besoin"][value="je-ne-sais-pas"]').check();
  await f.locator('input[name="type"][value="autre"]').check();
  await f.fill('#f-commune', 'Nice');
  await f.fill('#f-message', 'Message de test pour vérifier le chemin d’échec.');
  await f.fill('#f-nom', 'Test Échec');
  await f.locator('input[name="contactMode"][value="telephone"]').check();
  await f.fill('#f-telephone', '04 00 00 00 00');
  await sleep(2600);
  await f.locator('#submit-btn').click();
  await f.waitForSelector('#form-status .form-status__box');
  ok((await f.locator('#form-status').textContent())?.includes('n’a pas pu être envoyée'), 'message d’échec affiché quand l’envoi échoue');
  ok((await f.inputValue('#f-telephone')) === '04 00 00 00 00' && (await f.inputValue('#f-nom')) === 'Test Échec', 'données conservées après échec');
  ok(await f.locator('#submit-btn').isEnabled(), 'bouton réactivé après échec');
  await f.close();

  // ---- No-JS fallback (POST to /contact) ---------------------------------
  console.log('\nRepli sans JavaScript');
  smtp = new SMTPServer({ authOptional: true, disabledCommands: ['STARTTLS'], onData(s, _x, cb) { let b = ''; s.on('data', (d) => (b += d)); s.on('end', () => { received.push(b); cb(); }); } });
  await new Promise((r) => smtp.listen(SMTP_PORT, '127.0.0.1', r));
  const native = await browser.newPage({
    javaScriptEnabled: false, reducedMotion: 'reduce', viewport: { width: 390, height: 840 },
  });
  await native.goto(BASE + '/contact');
  ok(await native.locator('#contact-form').isVisible() && await native.locator('#w-email').isVisible() &&
    await native.locator('#w-telephone').isVisible(), 'sans JS : formulaire et deux moyens de contact disponibles');
  await native.locator('input[name="besoin"][value="reseaux-cablage"]').check();
  await native.locator('input[name="type"][value="installation"]').check();
  await native.fill('#f-commune', '06300');
  await native.fill('#f-message', 'Trois prises réseau à poser dans un bureau.');
  await native.fill('#f-nom', 'Navigateur Sans JS');
  const nativePhone = native.locator('input[name="contactMode"][value="telephone"]');
  await nativePhone.focus();
  await native.keyboard.press('Space');
  ok(await nativePhone.isChecked(), 'sans JS : choix du téléphone au clavier');
  await native.fill('#f-telephone', '+33 6 00 00 00 00');
  await native.setInputFiles('#f-fichiers-input', { name: 'plan.pdf', mimeType: 'application/pdf', buffer: pdf });
  await sleep(2600);
  const [nativePost] = await Promise.all([
    native.waitForResponse((response) => response.url().endsWith('/contact') && response.request().method() === 'POST'),
    native.locator('#submit-btn').click(),
  ]);
  ok(nativePost.ok() && await native.locator('#form-success').isVisible() && /1-plan\.pdf/.test(received.at(-1) ?? ''), 'sans JS : envoi multipart natif et PDF reçu');
  await native.close();

  const page = await (await fetch(BASE + '/contact', { headers: { 'X-Forwarded-For': '10.0.0.2' } })).text();
  const token = page.match(/name="_t" value="([^"]+)"/)?.[1] ?? '';
  ok(token.length > 20, 'jeton anti-spam présent');
  await sleep(2600);
  const body = new URLSearchParams({ _t: token, besoin: 'reseaux-cablage', type: 'installation', commune: '06300', message: 'Trois prises réseau à poser dans un bureau.', nom: 'Sans JS', contactMode: 'telephone', telephone: '+33 6 00 00 00 00' });
  const res = await fetch(BASE + '/contact', { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': '10.0.0.2', Origin: BASE } });
  if (res.status !== 200) console.log('    statut', res.status);
  const html = await res.text();
  ok(res.status === 200 && html.includes('Votre demande a bien été envoyée.') && !html.includes('id="contact-form"'), 'POST sans JS : succès rendu côté serveur');
  ok(/Sans JS/.test(received[received.length - 1] || ''), 'POST sans JS : e-mail reçu');
  const bad = new URLSearchParams({ _t: token, besoin: 'reseaux-cablage', type: 'installation', commune: '', message: 'court', nom: '', contactMode: '' });
  const r2 = await fetch(BASE + '/contact', { method: 'POST', body: bad, headers: { 'X-Forwarded-For': '10.0.0.3', Origin: BASE } });
  const h2 = await r2.text();
  ok(h2.includes('Le formulaire contient') && h2.includes('value="reseaux-cablage" checked'), 'POST sans JS : erreurs affichées et saisie conservée');
  const spam = new URLSearchParams({ _t: token, site_web: 'http://spam', besoin: 'fibre-optique', type: 'autre', commune: 'x', message: 'aaaaaaaaaaaa', nom: 'bot', contactMode: 'email', email: 'a@b.co' });
  const r3 = await fetch(BASE + '/api/contact', { method: 'POST', body: spam, headers: { Origin: BASE } });
  ok(r3.status === 400, 'API : pot de miel rejeté (' + r3.status + ')');
  const r4 = await fetch(BASE + '/api/contact', { method: 'POST', body: new URLSearchParams({ _t: 'x.y', besoin: 'fibre-optique' }), headers: { Origin: BASE } });
  ok(r4.status === 400, 'API : jeton invalide rejeté (' + r4.status + ')');

  // A token harvested from one network block must not be replayable from another.
  const stolen = await (await fetch(BASE + '/contact', { headers: { 'X-Forwarded-For': '203.0.113.7' } })).text();
  const stolenToken = stolen.match(/name="_t" value="([^"]+)"/)?.[1] ?? '';
  await sleep(2600);
  const replay = new URLSearchParams({ _t: stolenToken, besoin: 'fibre-optique', type: 'installation', commune: '06000', message: 'Raccordement de la fibre a prevoir dans un bureau.', nom: 'Rejoueur', contactMode: 'email', email: 'a@b.fr' });
  const r5 = await fetch(BASE + '/api/contact', { method: 'POST', body: replay, headers: { 'X-Forwarded-For': '198.51.100.4', Origin: BASE } });
  ok(r5.status === 400, 'API : jeton rejoué depuis une autre IP rejeté (' + r5.status + ')');
  const r6 = await fetch(BASE + '/api/contact', { method: 'POST', body: replay, headers: { 'X-Forwarded-For': '203.0.113.90', Origin: BASE } });
  ok(r6.status === 200, 'API : même bloc réseau accepté (' + r6.status + ')');

  // Content filtering marks the mail; it never refuses it.
  const sentBeforeFlagged = received.length;
  const sales = new URLSearchParams({ _t: stolenToken, besoin: 'fibre-optique', type: 'autre', commune: '06000', message: 'Dear Sir, we can improve your SEO and rank your website. See https://seo-boost.xyz and www.cheap-backlinks.top', nom: 'John', contactMode: 'email', email: 'a@b.fr' });
  const r7 = await fetch(BASE + '/api/contact', { method: 'POST', body: sales, headers: { 'X-Forwarded-For': '203.0.113.91', Origin: BASE } });
  ok(r7.status === 200, 'API : message suspect tout de même accepté (' + r7.status + ')');
  const flagged = received[received.length - 1] || '';
  ok(received.length > sentBeforeFlagged, 'message suspect : e-mail bien délivré');
  ok(flagged.includes('SPAM'), 'message suspect : objet marqué [SPAM?]');
  ok(/X-Enquiry-Spam-Score/i.test(flagged), 'message suspect : en-tête de score présent');
  // Undo quoted-printable soft line breaks before looking for the annotation.
  const flatBody = flagged.split('=' + String.fromCharCode(13) + String.fromCharCode(10)).join('').split('=' + String.fromCharCode(10)).join('');
  ok(flatBody.includes('Filtre anti-spam'), 'message suspect : motifs listés dans le corps');
} finally {
  await browser?.close();
  server.kill();
  await new Promise((r) => smtp.close(r));
}

console.log(`\n${failures === 0 ? 'Tous les contrôles passent.' : `${failures} contrôle(s) en échec.`}\n`);
process.exit(failures ? 1 : 0);
