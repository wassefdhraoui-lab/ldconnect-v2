import {
  advanceCustomerAutomation, hashAttachment,
  type AutomationProgress, type CustomerRequest, type PendingCustomerRequest,
} from './automation';
import type { Attachment } from './contact';

export const customerOutboxEnabled = () => process.env.CUSTOMER_OUTBOX_ENABLED?.trim() === 'true';

type ClaimedRequest = { lease: string; request: CustomerRequest };

export async function queueCustomerRequest(request: PendingCustomerRequest, attachments: Attachment[]) {
  const payload = {
    ...request,
    attachments: request.attachments.map((file, index) => ({ ...file, sha256: hashAttachment(attachments[index].content) })),
  };
  const created = await outboxRpc<boolean>('enqueue', {
    p_request: payload, p_files: attachments.map(file => file.content.toString('base64')),
  });
  if (created !== true) throw new Error('outbox-enqueue-failed');
}

export async function recordSmtpOutcome(
  requestId: string, outcome: 'accepted' | 'rejected' | 'ambiguous', acceptedAt?: Date,
) {
  if (await outboxRpc<boolean>('smtp', {
    p_id: requestId, p_outcome: outcome, p_accepted_at: acceptedAt?.toISOString() ?? null,
  }) !== true) throw new Error('outbox-smtp-save-failed');
}

export async function processCustomerOutbox(): Promise<string> {
  const job = await outboxRpc<ClaimedRequest | null>('claim', {});
  if (!job) return 'idle';
  const { request, lease } = job;
  const keys = { p_id: request.requestId, p_lease: lease };
  let progress: AutomationProgress;
  try {
    progress = await advanceCustomerAutomation(request, async index =>
      await outboxRpc<string>('file', { ...keys, p_index: index }));
  } catch {
    progress = { status: 'retry', code: 'outbox-read-failed' };
  }
  if (await outboxRpc<boolean>('finish', {
    ...keys, p_outcome: progress.status, p_code: 'code' in progress ? progress.code : null,
  }) !== true) throw new Error('outbox-lease-lost');
  return progress.status;
}

export function reviewCustomerOutbox(action: 'list' | 'inspect' | 'retry' | 'confirm-smtp',
  requestId: string | null, acceptedAt: string | null,
): Promise<unknown> {
  return outboxRpc('review', { p_action: action, p_id: requestId, p_accepted_at: acceptedAt });
}

async function outboxRpc<T>(command: string, args: Record<string, unknown>): Promise<T> {
  const origin = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const projectPattern = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/;
  if (!origin || !projectPattern.test(origin) || !key) throw new Error('outbox-not-configured');
  const response = await fetch(new URL('/rest/v1/rpc/ld_automation_' + command, origin), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key },
    body: JSON.stringify(args),
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error('outbox-unavailable');
  return await response.json() as T;
}
