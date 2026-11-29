import { createHash, createHmac } from 'node:crypto';
import { besoinOptions, labelFor, profilOptions, typeOptions, type Attachment, type Enquiry, type SpamReport } from './contact';

export type CustomerRequest = {
  schemaVersion: 1;
  requestId: string;
  submissionDate: string;
  emailAcceptedAt: string;
  customer: Enquiry;
  labels?: { profil: string; besoin: string; type: string };
  spam: Pick<SpamReport, 'score' | 'suspicious'>;
  attachments: { filename: string; contentType: string; sizeBytes: number; sha256?: string }[];
};

export type PendingCustomerRequest = Omit<CustomerRequest, 'emailAcceptedAt'>;

export function createCustomerRequest(
  requestId: string, submitted: Date, accepted: Date, enquiry: Enquiry,
  spam: SpamReport, files: Attachment[],
): CustomerRequest {
  return { ...prepareCustomerRequest(requestId, submitted, enquiry, spam, files), emailAcceptedAt: accepted.toISOString() };
}

export function prepareCustomerRequest(
  requestId: string, submitted: Date, enquiry: Enquiry, spam: SpamReport, files: Attachment[],
): PendingCustomerRequest {
  return {
    schemaVersion: 1,
    requestId,
    submissionDate: submitted.toISOString(),
    customer: {
      ...enquiry,
      email: enquiry.contactMode === 'email' ? enquiry.email : '',
      telephone: enquiry.contactMode === 'telephone' ? enquiry.telephone : '',
    },
    labels: {
      profil: enquiry.profil ? labelFor(profilOptions, enquiry.profil) : '',
      besoin: labelFor(besoinOptions, enquiry.besoin),
      type: labelFor(typeOptions, enquiry.type),
    },
    spam: { score: spam.score, suspicious: spam.suspicious },
    attachments: files.map(file => ({
      filename: file.filename, contentType: file.contentType, sizeBytes: file.content.length,
    })),
  };
}

type AutomationStatus = 'validated' | 'disabled' | 'invalid-config' | 'failed';

// Leave some time for outbox RPCs within the worker's 30-second function limit.
const WEBHOOK_BUDGET_MS = 25_000;

export async function validateWithAutomation(request: CustomerRequest): Promise<AutomationStatus> {
  const result = await sendAutomationMessage(request, 'validate', AbortSignal.timeout(WEBHOOK_BUDGET_MS));
  if (result === 'disabled' || result === 'invalid-config') return result;
  return typeof result !== 'string' && result.ok ? 'validated' : 'failed';
}

export function hashAttachment(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

export function automationConfigured(): boolean {
  return automationCredentials() !== null;
}

export type AutomationProgress =
  | { status: 'completed' | 'pending' }
  | { status: 'retry' | 'review' | 'paused'; code: string };

const permanentGoogleErrors = new Set([
  'invalid-body', 'invalid-envelope', 'unauthorized', 'invalid-request', 'unsupported-schema', 'invalid-attachment',
  'too-large', 'request-conflict', 'incompatible-spreadsheet', 'incompatible-registry', 'duplicate-request-id',
  'customer-row-missing', 'attachment-file-conflict', 'attachment-folder-conflict', 'attachment-link-conflict',
]);

export async function advanceCustomerAutomation(
  request: CustomerRequest, readAttachment: (index: number) => Promise<string>,
): Promise<AutomationProgress> {
  const signal = AbortSignal.timeout(WEBHOOK_BUDGET_MS);
  const registration = await sendAutomationMessage(request, 'register', signal);
  const progress = automationProgress(registration);
  if (typeof progress !== 'number') return progress;
  const content = await readAttachment(progress);
  if (!content) return { status: 'review', code: 'missing-attachment' };
  const upload = await sendAutomationMessage(request, { index: progress, content }, signal);
  const next = automationProgress(upload);
  return typeof next === 'number' ? { status: 'pending' } : next;
}

function automationProgress(result: WebhookResult): AutomationProgress | number {
  if (typeof result === 'string') {
    return { status: result === 'disabled' || result === 'invalid-config' ? 'paused' : 'retry', code: result };
  }
  if (result.ok) return result.nextAttachment ?? { status: 'completed' };
  if (result.error === 'writes-disabled' || result.error === 'not-enabled') {
    return { status: 'paused', code: result.error };
  }
  if (permanentGoogleErrors.has(result.error)) return { status: 'review', code: result.error };
  return { status: 'retry', code: 'google-unavailable' };
}

type WebhookFailure = 'webhook-timeout' | 'webhook-transport' | 'webhook-redirect' | 'webhook-http' | 'invalid-response';
type WebhookResult = { ok: true; nextAttachment?: number } | { ok: false; error: string } |
  WebhookFailure | 'disabled' | 'invalid-config';

async function sendAutomationMessage(
  request: CustomerRequest, operation: 'validate' | 'register' | { index: number; content: string }, signal: AbortSignal,
): Promise<WebhookResult> {
  const { requestId } = request;
  const action = typeof operation === 'string' ? operation : 'attachment';
  const started = performance.now();
  let stage = 'configuration';
  let postStatus: number | null = null;
  let httpStatus: number | null = null;
  const logFailure = (errorType: string) => {
    console.error('[Customer automation]', {
      requestId, action, stage, postStatus, httpStatus,
      elapsedMs: Math.round(performance.now() - started), errorType,
    });
  };
  const fail = (code: WebhookFailure | 'invalid-config', errorType: string) => {
    logFailure(errorType);
    return code;
  };
  const credentials = automationCredentials();
  if (!credentials) {
    return process.env.APPS_SCRIPT_WEBHOOK_URL?.trim() || process.env.APPS_SCRIPT_SHARED_SECRET?.trim()
      ? fail('invalid-config', 'InvalidConfiguration') : 'disabled';
  }
  const { url, secret } = credentials;
  const message = operation === 'validate' ? { ...request, validationOnly: true } : operation === 'register'
    ? { ...request, action: 'register' }
    : { schemaVersion: 1, action: 'attachment', requestId, ...operation };

  try {
    stage = 'sign';
    const payload = JSON.stringify({ ...message, issuedAt: new Date().toISOString() });
    const signature = createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
    stage = 'post';
    signal.throwIfAborted();
    let response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload, signature }),
      redirect: 'manual',
      signal,
    });
    postStatus = httpStatus = response.status;
    if (response.status === 302 || response.status === 303) {
      stage = 'redirect';
      const location = response.headers.get('location');
      if (!location) return fail('webhook-redirect', 'MissingLocation');
      const redirect = URL.parse(location);
      if (!redirect || !isGoogleUrl(redirect, 'script.googleusercontent.com') || redirect.pathname !== '/macros/echo') {
        return fail('webhook-redirect', 'InvalidLocation');
      }
      stage = 'response-get';
      httpStatus = null;
      response = await fetch(redirect, { method: 'GET', redirect: 'manual', signal });
      httpStatus = response.status;
    }
    if (response.status >= 300 && response.status < 400) {
      if (stage === 'post') stage = 'redirect';
      return fail('webhook-redirect', 'UnexpectedRedirect');
    }
    if (!response.ok) return fail('webhook-http', 'HttpError');

    stage = 'response-json';
    const body: unknown = await response.json();
    stage = 'response-schema';
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('invalid-response', 'InvalidSchema');
    const result = body as Record<string, unknown>;
    if (result.ok === false && typeof result.error === 'string' && result.error) {
      stage = 'google-result';
      logFailure('GoogleApplicationError');
      return { ok: false, error: result.error };
    }
    const validStatus = action === 'validate' ? result.status === 'validated' : action === 'register'
      ? result.status === 'registered' || result.status === 'existing' : result.status === 'attachment-saved';
    if (result.ok !== true || !validStatus) return fail('invalid-response', 'InvalidSchema');
    if (result.requestId !== requestId) {
      stage = 'request-id';
      return fail('invalid-response', 'RequestIdMismatch');
    }
    const next = result.nextAttachment;
    if (action === 'validate' || (result.complete === true && next === undefined)) return { ok: true };
    const lastSent = typeof operation === 'object' ? operation.index : -1;
    if (result.complete === false && typeof next === 'number' && Number.isInteger(next) &&
        next > lastSent && next < request.attachments.length) return { ok: true, nextAttachment: next };
    return fail('invalid-response', 'InvalidProgress');
  } catch (error) {
    if (signal.aborted) return fail('webhook-timeout', 'TimeoutError');
    if (error instanceof SyntaxError && stage === 'response-json') return fail('invalid-response', 'SyntaxError');
    return fail('webhook-transport', error instanceof TypeError ? 'TypeError' : 'Error');
  }
}

function automationCredentials() {
  const endpoint = process.env.APPS_SCRIPT_WEBHOOK_URL?.trim();
  const secret = process.env.APPS_SCRIPT_SHARED_SECRET?.trim();
  if (!endpoint || !secret || secret.length < 32) return null;
  try {
    const url = new URL(endpoint);
    return isGoogleUrl(url, 'script.google.com') && !url.search &&
      /^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname) ? { url, secret } : null;
  } catch {
    return null;
  }
}

function isGoogleUrl(url: URL, hostname: string): boolean {
  return url.protocol === 'https:' && url.hostname === hostname &&
    !url.username && !url.password && !url.port && !url.hash;
}
