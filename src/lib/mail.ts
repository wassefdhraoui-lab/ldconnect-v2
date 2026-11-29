/**
 * Delivery of enquiries by SMTP (nodemailer). Configuration comes from private
 * environment variables only. When they are missing, `isConfigured()` is false
 * and the API answers with a failure: delivery is never simulated.
 */
import nodemailer from 'nodemailer';
import type { Enquiry, Attachment, SpamReport } from './contact';
import { besoinOptions, typeOptions, profilOptions, labelFor } from './contact';

// Read at runtime only: nothing private is inlined into the build.
const get = (k: string) => {
  const v = process.env[k];
  return v && v.trim() ? v.trim() : null;
};

export function isConfigured(): boolean {
  return Boolean(get('CONTACT_TO') && get('SMTP_HOST') && get('MAIL_FROM'));
}

export class SmtpRecipientRejected extends Error {}

export async function sendEnquiry(
  e: Enquiry,
  meta: { ip: string; userAgent: string; spam?: SpamReport },
  attachments: Attachment[] = [],
  requestId?: string,
): Promise<void> {
  if (!isConfigured()) throw new Error('mail-not-configured');
  const recipient = get('CONTACT_TO')!;

  const transporter = nodemailer.createTransport({
    host: get('SMTP_HOST')!,
    port: Number(get('SMTP_PORT') ?? 587),
    secure: get('SMTP_SECURE') === 'true',
    auth: get('SMTP_USER') ? { user: get('SMTP_USER')!, pass: get('SMTP_PASS') ?? '' } : undefined,
  });

  const spam = meta.spam;
  const contact = e.contactMode === 'email' ? `E-mail : ${e.email}` : `Téléphone : ${e.telephone}`;
  const lines = [
    `Besoin : ${labelFor(besoinOptions, e.besoin)}`,
    `Type de demande : ${labelFor(typeOptions, e.type)}`,
    e.profil ? `Vous êtes : ${labelFor(profilOptions, e.profil)}` : null,
    e.entreprise ? `Entreprise : ${e.entreprise}` : null,
    `Commune / code postal : ${e.commune}`,
    `Nom : ${e.nom}`,
    contact,
    attachments.length ? `Pièces jointes : ${attachments.length} (${attachments.map((a) => a.filename).join(', ')})` : null,
    '',
    'Demande :',
    e.message,
    '',
    '—',
    `Reçu le ${new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })} via le formulaire du site.`,
  ].filter((l) => l !== null);

  // Flagged messages are delivered all the same: the filter annotates, it never decides.
  if (spam?.suspicious) {
    lines.push(
      '',
      `Filtre anti-spam : message suspect (score ${spam.score}).`,
      ...spam.reasons.map((r) => `• ${r}`),
    );
  }

  const result = await transporter.sendMail({
    from: { name: 'Site LDCONNECT', address: get('MAIL_FROM')! },
    to: recipient,
    replyTo: e.contactMode === 'email' && e.email ? e.email : undefined,
    subject: `${spam?.suspicious ? '[SPAM?] ' : ''}[Site] ${labelFor(besoinOptions, e.besoin)} — ${labelFor(typeOptions, e.type)} — ${e.commune}`,
    text: lines.join('\n'),
    headers: {
      'X-Enquiry-Origin': meta.ip,
      ...(requestId ? { 'X-Enquiry-Request-Id': requestId } : {}),
      ...(spam ? { 'X-Enquiry-Spam-Score': String(spam.score) } : {}),
    },
    attachments: attachments.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
  });
  // Nodemailer can resolve sendMail when only some envelope recipients were accepted.
  const intended = result.envelope?.to ?? [];
  const accepted = new Set(result.accepted ?? []);
  if (!intended.length || result.rejected?.length || !intended.every((address: string) => accepted.has(address))) {
    throw new SmtpRecipientRejected('mail-recipient-not-accepted');
  }
}
