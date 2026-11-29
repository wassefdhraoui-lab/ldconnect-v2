import type { APIRoute } from 'astro';
import { readEnquiry, validateEnquiry, verifyToken, throttled, readAttachments, clientIp } from '../../lib/contact';
import { isConfigured } from '../../lib/mail';
import { deliverEnquiry } from '../../lib/enquiry-delivery';

export const prerender = false;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export const POST: APIRoute = async ({ request, clientAddress }) => {
  const submitted = new Date();
  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return json({ ok: false, error: 'invalid' }, 400);
  }

  // Honeypot: real users never fill this field.
  if (typeof data.get('site_web') === 'string' && (data.get('site_web') as string).length > 0) {
    return json({ ok: false, error: 'rejected' }, 400);
  }
  const ip = clientIp(request.headers, clientAddress);
  if (!verifyToken(String(data.get('_t') ?? ''), ip)) {
    return json({ ok: false, error: 'rejected' }, 400);
  }

  const enquiry = readEnquiry(data);
  const errors = validateEnquiry(enquiry);
  const { files, error: fileError } = await readAttachments(data);
  if (fileError) errors.fichiers = fileError;
  if (Object.keys(errors).length) return json({ ok: false, error: 'validation', errors }, 422);

  // Throttle counts delivery attempts only, so validation mistakes never lock a visitor out.
  if (throttled(ip)) return json({ ok: false, error: 'throttled' }, 429);

  if (!isConfigured()) {
    console.error('[contact] delivery not configured (CONTACT_TO / SMTP_HOST / MAIL_FROM missing)');
    return json({ ok: false, error: 'delivery' }, 503);
  }

  try {
    await deliverEnquiry(enquiry, { ip, userAgent: request.headers.get('user-agent') ?? '' }, files, submitted);
    return json({ ok: true });
  } catch {
    console.error('[contact] delivery failed');
    return json({ ok: false, error: 'delivery' }, 502);
  }
};

export const GET: APIRoute = () => json({ ok: false, error: 'method' }, 405);
