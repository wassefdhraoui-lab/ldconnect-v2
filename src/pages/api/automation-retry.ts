import type { APIRoute } from 'astro';
import { timingSafeEqual } from 'node:crypto';
import { customerOutboxEnabled, processCustomerOutbox, reviewCustomerOutbox } from '../../lib/automation-outbox';

export const prerender = false;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 32) return false;
  const expected = Buffer.from('Bearer ' + secret);
  const actual = Buffer.from(request.headers.get('authorization') ?? '');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export const GET: APIRoute = async ({ request }) => {
  if (!authorized(request)) return json({ ok: false }, 401);
  if (!customerOutboxEnabled()) return json({ ok: false, status: 'disabled' }, 503);
  try {
    return json({ ok: true, status: await processCustomerOutbox() });
  } catch {
    return json({ ok: false, status: 'unavailable' }, 503);
  }
};

export const POST: APIRoute = async ({ request }) => {
  if (!authorized(request)) return json({ ok: false }, 401);
  if (!customerOutboxEnabled()) return json({ ok: false, status: 'disabled' }, 503);
  try {
    const raw = await request.text();
    const body = raw.length <= 2048 ? JSON.parse(raw) : null;
    if (!body || typeof body !== 'object') return json({ ok: false }, 400);
    const { action, requestId, acceptedAt, confirmed } = body;
    if (action === 'list') return json({ ok: true, result: await reviewCustomerOutbox(action, null, null) });
    if ((action !== 'inspect' && action !== 'retry' && action !== 'confirm-smtp') ||
        typeof requestId !== 'string' || !uuid.test(requestId)) return json({ ok: false }, 400);
    if (action === 'confirm-smtp' && (confirmed !== true || typeof acceptedAt !== 'string' ||
        !Number.isFinite(Date.parse(acceptedAt)) || acceptedAt !== new Date(acceptedAt).toISOString())) {
      return json({ ok: false }, 400);
    }
    return json({ ok: true, result: await reviewCustomerOutbox(action, requestId, action === 'confirm-smtp' ? acceptedAt : null) });
  } catch (error) {
    return json({ ok: false }, error instanceof SyntaxError ? 400 : 503);
  }
};
