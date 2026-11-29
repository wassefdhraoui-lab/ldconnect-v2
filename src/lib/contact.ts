/**
 * Enquiry form: option lists, server-side validation, anti-spam token.
 * Used by the contact page (no-JS POST fallback) and by /api/contact.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { services } from '../config/services';

export const besoinOptions = [
  ...services.map((s) => ({ value: s.slug, label: s.name })),
  { value: 'je-ne-sais-pas', label: 'Je ne sais pas' },
];

export const typeOptions = [
  { value: 'installation', label: 'Installation' },
  { value: 'modification', label: 'Modification' },
  { value: 'depannage', label: 'Dépannage' },
  { value: 'autre', label: 'Autre' },
];

export const profilOptions = [
  { value: '', label: 'Sélectionner (facultatif)' },
  { value: 'particulier', label: 'Particulier' },
  { value: 'entreprise', label: 'Entreprise' },
  { value: 'syndic', label: 'Syndic / gestionnaire' },
  { value: 'telecom', label: 'Professionnel des télécoms' },
  { value: 'autre', label: 'Autre' },
];

export const contactModeOptions = [
  { value: 'email', label: 'Par e-mail' },
  { value: 'telephone', label: 'Par téléphone' },
];

export type Enquiry = {
  besoin: string;
  type: string;
  profil: string;
  commune: string;
  message: string;
  nom: string;
  contactMode: string;
  email: string;
  telephone: string;
  entreprise: string;
};

export type Errors = Partial<Record<keyof Enquiry | 'fichiers', string>>;

const str = (v: FormDataEntryValue | null | undefined, max = 500) =>
  typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '';

export function readEnquiry(data: FormData): Enquiry {
  return {
    besoin: str(data.get('besoin'), 50),
    type: str(data.get('type'), 50),
    profil: str(data.get('profil'), 50),
    commune: str(data.get('commune'), 120),
    message: str(data.get('message'), 4000),
    nom: str(data.get('nom'), 120),
    contactMode: str(data.get('contactMode'), 20),
    email: str(data.get('email'), 200),
    telephone: str(data.get('telephone'), 40),
    entreprise: str(data.get('entreprise'), 160),
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Accepts French national (0X XX XX XX XX) and international (+33 …) formats with spaces, dots or dashes.
const PHONE_RE = /^(?:\+|00)?[\d][\d\s.\-()]{7,}$/;

export function validateEnquiry(e: Enquiry): Errors {
  const errors: Errors = {};
  if (!besoinOptions.some((o) => o.value === e.besoin)) errors.besoin = 'Choisissez le besoin qui correspond à votre demande.';
  if (!typeOptions.some((o) => o.value === e.type)) errors.type = 'Indiquez le type de demande.';
  if (e.profil && !profilOptions.some((o) => o.value === e.profil)) errors.profil = 'Choisissez une valeur dans la liste.';
  if (e.commune.length < 2) errors.commune = 'Indiquez la commune ou le code postal du lieu concerné.';
  if (e.message.length < 10) errors.message = 'Décrivez votre demande en quelques phrases (10 caractères au minimum).';
  if (e.nom.length < 2) errors.nom = 'Indiquez votre nom.';
  if (e.contactMode === 'email') {
    if (!e.email) errors.email = 'Indiquez l’adresse e-mail à laquelle vous recontacter.';
    else if (!EMAIL_RE.test(e.email)) errors.email = 'Cette adresse e-mail ne semble pas valide. Vérifiez sa saisie.';
  } else if (e.contactMode === 'telephone') {
    const digits = e.telephone.replace(/\D/g, '');
    if (!e.telephone) errors.telephone = 'Indiquez le numéro de téléphone auquel vous recontacter.';
    else if (!PHONE_RE.test(e.telephone) || digits.length < 9 || digits.length > 15) errors.telephone = 'Ce numéro de téléphone ne semble pas valide. Vérifiez sa saisie.';
  } else {
    errors.contactMode = 'Choisissez comment vous souhaitez être recontacté.';
  }
  return errors;
}

export const labelFor = (opts: { value: string; label: string }[], v: string) => opts.find((o) => o.value === v)?.label ?? v;

/* ---- Anti-spam: signed token, honeypot, throttle, content scoring -------- */

const secret = () => process.env.FORM_SECRET || undefined;

/** The visitor's address, taken from the proxy header when the site runs behind one. */
export function clientIp(headers: Headers, fallback?: string): string {
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || fallback || 'unknown';
}

/**
 * IPv4 -> /24, IPv6 -> /64. Binding the token to a network block rather than to
 * a single address survives a visitor's address rotating mid-session (mobile
 * networks, CGNAT) while still forcing a bot to load the page from the same
 * range it posts from.
 */
function ipScope(ip: string): string {
  const v4 = /^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/.exec(ip);
  if (v4) return `v4:${v4[1]}`;
  if (ip.includes(':')) return `v6:${ip.split(':').slice(0, 4).join(':')}`;
  return `raw:${ip}`;
}

export function issueToken(ip: string): string | null {
  const s = secret();
  if (!s) return null;
  const ts = Date.now().toString(36);
  const sig = createHmac('sha256', s).update(`${ts}|${ipScope(ip)}`).digest('base64url');
  return `${ts}.${sig}`;
}

/**
 * Valid if signed with our secret for this visitor's network block and between
 * 2.5 s and 6 h old (a human took time to fill the form). The IP binding is what
 * stops a harvested token from being replayed at scale: a token fetched once is
 * only worth anything to the range that asked for it.
 */
export function verifyToken(token: string, ip: string): boolean {
  const s = secret();
  if (!s || !token) return false;
  const [ts, sig] = token.split('.');
  if (!ts || !sig) return false;
  const expected = createHmac('sha256', s).update(`${ts}|${ipScope(ip)}`).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  const age = Date.now() - parseInt(ts, 36);
  return age > 2500 && age < 6 * 60 * 60 * 1000;
}

const hits = new Map<string, number[]>();
/**
 * At most 5 submissions per IP per 15 minutes.
 *
 * NOTE: in-memory, so it only holds within a single server process. On Vercel
 * each serverless instance keeps its own counter and a cold start resets it —
 * treat this as a brake on one noisy client, not as a hard quota. A real
 * distributed limit needs a shared store (Vercel KV / Upstash Redis).
 */
export function throttled(ip: string): boolean {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 15 * 60 * 1000);
  if (list.length >= 5) { hits.set(ip, list); return true; }
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return false;
}

/* ---- Content scoring ----------------------------------------------------- */

/**
 * Terms that have no place in an enquiry about fibre, cabling, CCTV or alarms,
 * but that carry most of the unsolicited mail a small company's form receives.
 */
const SPAM_TERMS = [
  'seo', 'référencement naturel', 'referencement naturel', 'backlink', 'netlinking', 'guest post',
  'domain authority', 'link insertion', 'première page de google', 'premiere page de google',
  'top of google', 'rank your', 'ranking on google', 'increase your traffic', 'more traffic',
  'web design service', 'développement de site', 'developpement de site', 'refonte de votre site',
  'crypto', 'bitcoin', 'forex', 'trading', 'casino', 'viagra', 'cialis',
  'loan offer', 'investment opportunity', 'business proposal', 'dear sir', 'dear owner', 'dear ceo',
  'bulk email', 'email marketing list', 'b2b leads', 'base de données de prospects',
  'base de donnees de prospects', 'click here', 'limited offer', 'act now', 'money back',
];

// Non-global: safe for .test(). The counting pass below uses its own global copy.
const LINK_SRC = String.raw`(?:https?:\/\/|www\.)\S+|[\w.-]+\.(?:com|net|org|ru|cn|xyz|top|info|biz|online|site|shop|club|live|icu)\b`;
const LINK_RE = new RegExp(LINK_SRC, 'i');
const LINK_RE_G = new RegExp(LINK_SRC, 'gi');
const MARKUP_RE = /\[\/?url|\[\/?link|<a\s|<\/a>|<script/i;
/** Cyrillic, Arabic, Devanagari, CJK, kana, hangul — none expected on a French local form. */
const FOREIGN_RE = /[\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/;

export type SpamReport = { score: number; reasons: string[]; suspicious: boolean };

/** At or above this score the enquiry is flagged — it is still delivered. */
export const SPAM_THRESHOLD = 4;

/**
 * Scores an enquiry on what it says, after the honeypot and token have already
 * had their say. Nothing here rejects a message: the score only marks the mail,
 * so a false positive costs the visitor nothing and never loses a real client.
 */
export function scoreSpam(e: Enquiry): SpamReport {
  const reasons: string[] = [];
  let score = 0;
  const add = (n: number, why: string) => { score += n; reasons.push(why); };

  const links = e.message.match(LINK_RE_G) ?? [];
  if (links.length === 1) add(2, '1 lien dans le message');
  else if (links.length > 1) add(4, `${links.length} liens dans le message`);

  if (LINK_RE.test(`${e.nom} ${e.commune} ${e.entreprise}`)) {
    add(4, 'lien ou nom de domaine dans le nom, la commune ou l’entreprise');
  }
  if (MARKUP_RE.test(e.message)) add(4, 'balises HTML ou BBCode dans le message');
  if (FOREIGN_RE.test(`${e.message} ${e.nom} ${e.commune}`)) add(4, 'alphabet non latin');

  const haystack = `${e.message} ${e.nom} ${e.entreprise}`.toLowerCase();
  const hit = SPAM_TERMS.filter((t) => haystack.includes(t));
  if (hit.length) add(Math.min(hit.length * 2, 6), `termes caractéristiques : ${hit.slice(0, 5).join(', ')}`);

  const letters = e.message.replace(/[^A-Za-zÀ-ÿ]/g, '');
  if (letters.length > 40 && letters.replace(/[^A-ZÀ-Þ]/g, '').length / letters.length > 0.6) {
    add(1, 'message presque entièrement en majuscules');
  }
  if (/(.)\1{9,}/.test(e.message)) add(2, 'caractère répété en rafale');

  return { score, reasons, suspicious: score >= SPAM_THRESHOLD };
}

/* ---- Optional attachments (photos, PDF) ---------------------------------- */

export const FILE_MAX_COUNT = 10;
export const FILE_MAX_BYTES = 4 * 1024 * 1024;        // par fichier
export const FILE_MAX_TOTAL = 4 * 1024 * 1024;        // au total (limite de 4,5 Mo par requête sur Vercel)

/** Megabytes, for the French messages and the field help text. */
export const mo = (bytes: number) => `${String(bytes / 1024 / 1024).replace('.', ',')} Mo`;
export const FILE_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf,.jpg,.jpeg,.png,.webp,.heic,.pdf';

export type Attachment = { filename: string; content: Buffer; contentType: string };

/** Detects the real file type from its signature; the declared MIME type is not trusted. */
function sniff(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (/^(heic|heix|hevc|hevx|mif1|msf1|heim|heis)$/.test(brand)) return 'image/heic';
    if (brand === 'avif') return 'image/avif';
  }
  return null;
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/avif': 'avif', 'application/pdf': 'pdf' };

export const FILE_ERROR = {
  count: `Vous pouvez joindre ${FILE_MAX_COUNT} fichiers au maximum.`,
  size: `Chaque fichier doit faire ${mo(FILE_MAX_BYTES)} au maximum.`,
  total: `Les fichiers joints dépassent ${mo(FILE_MAX_TOTAL)} au total. Retirez-en un ou réduisez leur taille.`,
  type: 'Seuls les fichiers JPG, PNG, WebP, HEIC et PDF sont acceptés.',
};

/** Reads and validates uploaded files. Returns either the attachments or a French error message. */
export async function readAttachments(data: FormData): Promise<{ files: Attachment[]; error?: string }> {
  const entries = data.getAll('fichiers').filter((f): f is File => typeof f !== 'string' && f.size > 0);
  if (entries.length === 0) return { files: [] };
  if (entries.length > FILE_MAX_COUNT) return { files: [], error: FILE_ERROR.count };
  let total = 0;
  const files: Attachment[] = [];
  for (const [i, f] of entries.entries()) {
    if (f.size > FILE_MAX_BYTES) return { files: [], error: FILE_ERROR.size };
    total += f.size;
    if (total > FILE_MAX_TOTAL) return { files: [], error: FILE_ERROR.total };
    const content = Buffer.from(await f.arrayBuffer());
    const type = sniff(content);
    if (!type) return { files: [], error: FILE_ERROR.type };
    const base = (f.name || '').replace(/\.[^.]+$/, '').normalize('NFKD').replace(/[^\w\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || `piece-${i + 1}`;
    files.push({ filename: `${i + 1}-${base}.${EXT[type]}`, content, contentType: type });
  }
  return { files };
}
