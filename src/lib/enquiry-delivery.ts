import { randomUUID } from 'node:crypto';
import { automationConfigured, createCustomerRequest, prepareCustomerRequest, validateWithAutomation } from './automation';
import { customerOutboxEnabled, queueCustomerRequest, recordSmtpOutcome } from './automation-outbox';
import { scoreSpam, type Attachment, type Enquiry } from './contact';
import { sendEnquiry, SmtpRecipientRejected } from './mail';

export async function deliverEnquiry(
  enquiry: Enquiry, meta: { ip: string; userAgent: string }, files: Attachment[], submitted: Date,
): Promise<void> {
  const requestId = randomUUID();
  const spam = scoreSpam(enquiry);
  if (customerOutboxEnabled()) {
    if (!automationConfigured()) throw new Error('automation-not-configured');
    await queueCustomerRequest(prepareCustomerRequest(requestId, submitted, enquiry, spam, files), files);
    try {
      await sendEnquiry(enquiry, { ...meta, spam }, files, requestId);
    } catch (error) {
      const rejected = error instanceof SmtpRecipientRejected ||
        (error && typeof error === 'object' && 'code' in error && error.code === 'EENVELOPE');
      await markSmtpOutcome(requestId, rejected ? 'rejected' : 'ambiguous');
      throw error;
    }
    await markSmtpOutcome(requestId, 'accepted', new Date());
    return;
  }
  await sendEnquiry(enquiry, { ...meta, spam }, files, requestId);

  try {
    const request = createCustomerRequest(requestId, submitted, new Date(), enquiry, spam, files);
    const status = await validateWithAutomation(request);
    if (status === 'disabled') console.info('[automation] disabled');
    if (status === 'invalid-config' || status === 'failed') {
      console.warn('[automation] validation unavailable', { requestId, status });
    }
  } catch {
    console.warn('[automation] validation unavailable', { requestId, status: 'failed' });
  }
}

async function markSmtpOutcome(requestId: string, outcome: 'accepted' | 'rejected' | 'ambiguous', acceptedAt?: Date) {
  try {
    await recordSmtpOutcome(requestId, outcome, acceptedAt);
  } catch {
    console.warn('[automation] SMTP outcome could not be saved', { requestId, outcome });
  }
}
