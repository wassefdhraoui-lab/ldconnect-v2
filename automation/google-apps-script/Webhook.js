const WEBHOOK_MAX_BYTES = 64 * 1024;
const WEBHOOK_MAX_AGE_MS = 5 * 60 * 1000;
const WEBHOOK_FUTURE_SKEW_MS = 30 * 1000;
const WEBHOOK_FILE_LIMIT = 4 * 1024 * 1024;
const WEBHOOK_ATTACHMENT_BODY_LIMIT = 4 * Math.ceil(WEBHOOK_FILE_LIMIT / 3) + 2048;
const WEBHOOK_REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const WEBHOOK_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/avif', 'application/pdf'];

function doPost(e) {
  try {
    return ContentService.createTextOutput(JSON.stringify(validateWebhook_(e)))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    const code = error instanceof CustomerWriteError ? error.message : 'unavailable';
    return ContentService.createTextOutput(JSON.stringify(webhookError_(code)))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function validateWebhook_(e) {
  const post = e && e.postData;
  const body = post && post.contents;
  if (typeof body !== 'string' || !body || !/^application\/json(?:\s*;|$)/i.test(post.type)) {
    return webhookError_('invalid-body');
  }
  const bodyBytes = Math.max(body.length, Number(post.length) || 0);
  if (bodyBytes > WEBHOOK_ATTACHMENT_BODY_LIMIT) {
    return webhookError_('too-large');
  }

  const envelope = parseWebhookObject_(body);
  if (!envelope || typeof envelope.payload !== 'string' || typeof envelope.signature !== 'string' ||
      !/^[0-9a-f]{64}$/.test(envelope.signature)) {
    return webhookError_(bodyBytes > WEBHOOK_MAX_BYTES ? 'too-large' : 'invalid-envelope');
  }

  const properties = PropertiesService.getScriptProperties();
  const secret = (properties.getProperty('APPS_SCRIPT_SHARED_SECRET') || '').trim();
  const env = (properties.getProperty('APP_ENV') || '').trim();
  const writes = properties.getProperty('ENABLE_CUSTOMER_WRITES') === 'true';
  if (secret.length < 32 || (env !== 'development' && !(env === 'production' && writes))) {
    return webhookError_('not-enabled');
  }
  if (!equalWebhookSignatures_(envelope.signature, webhookHmac_(envelope.payload, secret))) {
    return webhookError_('unauthorized');
  }

  const payload = parseWebhookObject_(envelope.payload);
  if (!payload || payload.schemaVersion !== 1) return webhookError_('unsupported-schema');
  const { issuedAt, validationOnly, action, ...request } = payload;
  const attachment = action === 'attachment';
  if (!attachment && (bodyBytes > WEBHOOK_MAX_BYTES || Utilities.newBlob(body).getBytes().length > WEBHOOK_MAX_BYTES)) {
    return webhookError_('too-large');
  }
  if (attachment && /[^\x00-\x7f]/.test(body)) return webhookError_('invalid-attachment');
  const signed = webhookTimestamp_(issuedAt);
  const now = Date.now();
  if (signed < now - WEBHOOK_MAX_AGE_MS || signed > now + WEBHOOK_FUTURE_SKEW_MS ||
      !Number.isFinite(signed)) return webhookError_('invalid-timestamp');
  if (attachment) {
    if (!writes) return webhookError_('writes-disabled');
    if (!WEBHOOK_REQUEST_ID.test(request.requestId) || !Number.isInteger(request.index) ||
        request.index < 0 || request.index >= 10 || typeof request.content !== 'string' ||
        !request.content.length || request.content.length % 4 !== 0 ||
        /[^A-Za-z0-9+/=]/.test(request.content) || !/^[^=]*={0,2}$/.test(request.content)) {
      return webhookError_('invalid-attachment');
    }
  } else {
    if (action !== undefined && action !== 'register') return webhookError_('invalid-request');
    if (!validWebhookRequest_(request, signed)) return webhookError_('invalid-request');
    if (action === 'register' && !writes) return webhookError_('writes-disabled');
    if (writes && validationOnly !== true && !request.attachments.every(file =>
      typeof file.sha256 === 'string' && /^[0-9a-f]{64}$/.test(file.sha256))) return webhookError_('invalid-request');
  }

  // Within the cache window an identical retry can recover a lost response.
  // A fresh signature changes issuedAt, while the request fingerprint stays the same.
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return webhookError_('unavailable');
  try {
    if (attachment) return attachCustomerFileLocked_(request, getAutomationConfig_());
    if (writes && validationOnly !== true) return registerCustomerLocked_(request, getAutomationConfig_());
    const fingerprint = webhookHmac_(JSON.stringify(request), secret);
    const cacheKey = 'customer-validation-v1:' + request.requestId;
    const cache = CacheService.getScriptCache();
    const previous = cache.get(cacheKey);
    if (previous && previous !== fingerprint) return webhookError_('request-conflict');
    if (!previous) cache.put(cacheKey, fingerprint, 600);
  } finally {
    lock.releaseLock();
  }
  return { ok: true, status: 'validated', requestId: request.requestId };
}

function validWebhookRequest_(request, signed) {
  const submitted = webhookTimestamp_(request.submissionDate);
  const accepted = webhookTimestamp_(request.emailAcceptedAt);
  if (!Number.isFinite(submitted) || !Number.isFinite(accepted) || submitted > accepted || accepted > signed ||
      typeof request.requestId !== 'string' ||
      !WEBHOOK_REQUEST_ID.test(request.requestId)) return false;

  const c = request.customer;
  if (!c || !webhookText_(c.nom, 2, 120) || !webhookText_(c.commune, 2, 120) ||
      !webhookText_(c.message, 10, 4000) || !webhookText_(c.entreprise, 0, 160) ||
      !webhookText_(c.profil, 0, 50) || !webhookText_(c.besoin, 1, 50) ||
      !webhookText_(c.type, 1, 50) || !webhookText_(c.email, 0, 200) ||
      !webhookText_(c.telephone, 0, 40)) return false;

  if (c.contactMode === 'email') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email) || c.telephone !== '') return false;
  } else if (c.contactMode === 'telephone') {
    const digits = c.telephone.replace(/\D/g, '').length;
    if (!/^(?:\+|00)?\d[\d\s.\-()]{7,}$/.test(c.telephone) || digits < 9 || digits > 15 || c.email !== '') return false;
  } else {
    return false;
  }

  const { spam, attachments } = request;
  const { labels } = request;
  if (labels !== undefined && (!labels || !webhookText_(labels.profil, 0, 80) ||
      !webhookText_(labels.besoin, 1, 80) || !webhookText_(labels.type, 1, 80))) return false;
  if (!spam || !Number.isSafeInteger(spam.score) || spam.score < 0 ||
      typeof spam.suspicious !== 'boolean' || !Array.isArray(attachments) || attachments.length > 10) return false;
  if (!attachments.every(file => file && typeof file.filename === 'string' && /^[\w.-]{1,72}$/.test(file.filename) &&
      WEBHOOK_FILE_TYPES.includes(file.contentType) && Number.isSafeInteger(file.sizeBytes) &&
      file.sizeBytes > 0 && file.sizeBytes <= WEBHOOK_FILE_LIMIT)) return false;
  return attachments.reduce((total, file) => total + file.sizeBytes, 0) <= WEBHOOK_FILE_LIMIT;
}

function webhookText_(value, minimum, maximum) {
  return typeof value === 'string' && value.trim().length >= minimum && value.length <= maximum;
}

function webhookTimestamp_(value) {
  if (typeof value !== 'string') return NaN;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value ? timestamp : NaN;
}

function parseWebhookObject_(raw) {
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function webhookHmac_(payload, secret) {
  return Utilities.computeHmacSha256Signature(payload, secret, Utilities.Charset.UTF_8)
    .map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
}

function equalWebhookSignatures_(actual, expected) {
  let difference = 0;
  for (let index = 0; index < expected.length; index++) {
    difference |= actual.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return difference === 0;
}

function webhookError_(error) {
  return { ok: false, error };
}
