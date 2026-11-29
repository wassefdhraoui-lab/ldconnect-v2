#!/usr/bin/env node
/**
 * Private launch checklist. Prints what is still missing before the site can
 * go live. Run: `npm run checklist`. Reads `.env` if present.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve('.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const { site, launchRequirements } = await import('../src/config/site.ts');

const missing = launchRequirements.filter((r) => !r.ok);
const ok = launchRequirements.filter((r) => r.ok);

console.log(`\nLDCONNECT — checklist de mise en ligne (${site.city})\n`);
for (const r of ok) console.log(`  [x] ${r.key}`);
for (const r of missing) console.log(`  [ ] ${r.key}`);

const optional = [
  ['Heures d’ouverture (facultatif)', !!site.hours],
  ['Adresse publique (facultatif)', !!site.contact.address],
  ['Lien carte (facultatif)', !!site.contact.mapUrl],
  ['Capital social (si société)', !!site.legal.capital],
  ['Numéro de TVA (ou mention de franchise)', !!site.legal.vatNumber],
  ['Photographies autorisées (facultatif)', Object.values(site.photos).some(Boolean)],
];
console.log('\n  Facultatif :');
for (const [k, v] of optional) console.log(`  [${v ? 'x' : ' '}] ${k}`);

console.log(`\n  Indexation : ${site.indexable ? 'ACTIVE (production)' : 'désactivée (noindex, robots Disallow)'}`);
console.log(`\n  ${missing.length === 0 ? 'Aucun bloqueur.' : `${missing.length} élément(s) bloquant(s) avant mise en ligne.`}\n`);
process.exit(missing.length === 0 ? 0 : 1);
