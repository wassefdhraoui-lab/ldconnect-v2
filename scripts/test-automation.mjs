import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { extname } from 'node:path';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const secret = 'fictional-secret-for-local-tests-only';
const recipient = 'office@example.test';
const endpoint = 'https://script.google.com/macros/s/fake-deployment/exec';
Object.assign(process.env, {
  APPS_SCRIPT_WEBHOOK_URL: endpoint, APPS_SCRIPT_SHARED_SECRET: secret,
  FORM_SECRET: secret, CONTACT_TO: recipient, SMTP_HOST: 'smtp.example.test',
  MAIL_FROM: 'website@example.test', SMTP_USER: '', SMTP_PASS: '',
  CUSTOMER_OUTBOX_ENABLED: 'false',
});

const mockedMail = 'data:text/javascript,export default { createTransport: () => ({ sendMail: globalThis.testSmtpSend }) }';
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'nodemailer') return nextResolve(mockedMail, context);
    if (context.parentURL?.endsWith('.ts') && specifier.startsWith('.') && !extname(specifier)) {
      return nextResolve(specifier + '.ts', context);
    }
    return nextResolve(specifier, context);
  },
});
const { POST } = await import('../src/pages/api/contact.ts');
const { GET: runRetry, POST: manageRetry } = await import('../src/pages/api/automation-retry.ts');
hooks.deregister();

const customer = {
  nom: 'Camille Exemple', contactMode: 'email', email: 'visitor@example.test', telephone: '',
  entreprise: '', profil: '', commune: '06000', besoin: 'fibre-optique', type: 'installation',
  message: 'Une demande fictive avec des accents.',
};
const sign = (payload, key = secret) => createHmac('sha256', key).update(payload).digest('hex');
const accepted = { envelope: { to: [recipient] }, accepted: [recipient], rejected: [] };

let client = 0;
function submit(overrides = {}, fileCount = 0) {
  const scope = '192.0.' + ++client;
  const timestamp = (Date.now() - 5000).toString(36);
  const token = timestamp + '.' + createHmac('sha256', secret).update(timestamp + '|v4:' + scope).digest('base64url');
  const body = new FormData();
  for (const [key, value] of Object.entries({ ...customer, _t: token, emailSent: 'true', ...overrides })) {
    body.set(key, value);
  }
  for (let i = 0; i < fileCount; i++) {
    body.append('fichiers', new Blob(['%PDF-1.4 fictional'], { type: 'text/plain' }), 'test.pdf');
  }
  const request = new Request('https://site.example.test/api/contact', { method: 'POST', body });
  return POST({ request, clientAddress: scope + '.1' });
}

test('accepted SMTP delivery precedes automation and keeps one request ID through the Google redirect', async t => {
  const events = [];
  let requestId;
  globalThis.testSmtpSend = message => {
    events.push('smtp');
    assert.equal(message.to, recipient);
    requestId = message.headers['X-Enquiry-Request-Id'];
    return accepted;
  };
  const output = 'https://script.googleusercontent.com/macros/echo?fake=1';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    events.push(options.method);
    if (options.method === 'GET') {
      assert.equal(url.href, output);
      assert.equal(options.body, undefined);
      assert.equal(options.redirect, 'manual');
      return Response.json({ ok: true, status: 'validated', requestId });
    }
    assert.equal(url.href, endpoint);
    assert.equal(options.redirect, 'manual');
    const { payload, signature } = JSON.parse(options.body);
    assert.equal(signature, sign(payload));
    const data = JSON.parse(payload);
    assert.equal(data.requestId, requestId);
    assert.ok(data.submissionDate <= data.emailAcceptedAt && data.emailAcceptedAt <= data.issuedAt);
    assert.deepEqual(data.attachments, [{ filename: '1-test.pdf', contentType: 'application/pdf', sizeBytes: 18 }]);
    assert.equal(data.customer.telephone, '');
    return new Response(null, { status: 302, headers: { Location: output } });
  });
  const warn = t.mock.method(console, 'warn', () => {});
  const response = await submit({ telephone: 'unvalidated inactive field' }, true);
  assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual(events, ['smtp', 'POST', 'GET']);
  assert.equal(warn.mock.callCount(), 0);
  assert.match(requestId, /^[0-9a-f-]{36}$/);
});

test('SMTP errors, rejected or missing intended recipients, and invalid submissions prevent automation', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected network'); });
  t.mock.method(console, 'error', () => {});
  let sends = 0;
  for (const result of [
    new Error('fictional SMTP error'),
    { ...accepted, accepted: [], rejected: [recipient] },
    { ...accepted, accepted: ['other@example.test'] },
    { envelope: { to: [recipient, 'other@example.test'] }, accepted: [recipient], rejected: ['other@example.test'] },
  ]) {
    globalThis.testSmtpSend = () => {
      sends++;
      if (result instanceof Error) throw result;
      return result;
    };
    assert.equal((await submit()).status, 502);
  }
  assert.equal((await submit({ nom: '' })).status, 422);
  assert.equal(sends, 4);
  assert.equal(fetch.mock.callCount(), 0);
});

test('automation failure leaves email success intact without a second send and preserves its request ID', async t => {
  let sends = 0;
  let requestId;
  globalThis.testSmtpSend = message => {
    sends++;
    requestId = message.headers['X-Enquiry-Request-Id'];
    return accepted;
  };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: false, error: 'unavailable' }));
  const warn = t.mock.method(console, 'warn', () => {});
  const response = await submit();
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(sends, 1);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(JSON.parse(JSON.parse(fetch.mock.calls[0].arguments[1].body).payload).requestId, requestId);
  assert.deepEqual(warn.mock.calls[0].arguments[1], { requestId, status: 'failed' });
});

test('untrusted redirects are refused and missing config keeps SMTP-only delivery', async t => {
  globalThis.testSmtpSend = () => accepted;
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, {
    status: 302, headers: { Location: 'https://script.googleusercontent.com.example.test/macros/echo' },
  }));
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal((await submit()).status, 200);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(warn.mock.callCount(), 1);
  const info = t.mock.method(console, 'info', () => {});
  delete process.env.APPS_SCRIPT_WEBHOOK_URL;
  delete process.env.APPS_SCRIPT_SHARED_SECRET;
  try {
    assert.equal((await submit()).status, 200);
    assert.equal(fetch.mock.callCount(), 1);
    assert.deepEqual(info.mock.calls[0].arguments, ['[automation] disabled']);
  } finally {
    Object.assign(process.env, { APPS_SCRIPT_WEBHOOK_URL: endpoint, APPS_SCRIPT_SHARED_SECRET: secret });
  }
});

test('Apps Script validates signatures, expiry, schema, fields, size and request ID reuse', () => {
  const { post } = mockAppsScript(false);
  const now = Date.now();
  const iso = offset => new Date(now + offset).toISOString();
  const requestId = randomUUID();
  const request = {
    schemaVersion: 1, requestId, submissionDate: iso(-1200), emailAcceptedAt: iso(-1000),
    customer, spam: { score: 0, suspicious: false }, attachments: [], issuedAt: iso(0),
  };
  const payload = JSON.stringify(request);
  const envelope = (body, signature = sign(body)) => JSON.stringify({ payload: body, signature });
  const success = { ok: true, status: 'validated', requestId };
  assert.deepEqual(post(envelope(payload)), success);
  assert.deepEqual(post(envelope(JSON.stringify({ ...request, issuedAt: iso(10) }))), success);
  assert.equal(post(envelope(payload, '0'.repeat(64))).error, 'unauthorized');
  assert.equal(post(envelope(payload.replace('06000', '06300'), sign(payload))).error, 'unauthorized');
  assert.equal(post(envelope(JSON.stringify({ ...request, issuedAt: iso(-301_000) }))).error, 'invalid-timestamp');
  assert.equal(post(envelope(JSON.stringify({ ...request, schemaVersion: 2 }))).error, 'unsupported-schema');
  assert.equal(post(envelope(JSON.stringify({ ...request, customer: { ...customer, nom: undefined } }))).error, 'invalid-request');
  assert.equal(post(envelope(payload.replace('06000', '06300'))).error, 'request-conflict');
  assert.equal(post('é'.repeat(33_000)).error, 'too-large');
  assert.equal(post(envelope(JSON.stringify({ ...request, action: 'register' }))).error, 'writes-disabled');
});

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const signedBytes = bytes => [...bytes].map(byte => byte << 24 >> 24);
const fixtureBytes = Buffer.from('%PDF-1.4 fictional');
const manifest = {
  filename: 'same.pdf', contentType: 'application/pdf', sizeBytes: fixtureBytes.length, sha256: sha(fixtureBytes),
};

function mockSheet(name, max = 2) {
  const values = [];
  const links = new Map();
  const formats = new Map();
  const read = (row, col) => values[row - 1]?.[col - 1] ?? '';
  function cell(row, col, height = 1, width = 1) {
    return {
      getValues: () => Array.from({ length: height }, (_, i) =>
        Array.from({ length: width }, (_, j) => read(row + i, col + j))),
      getFormulas: () => [Array(width).fill('')],
      getFormula: () => '',
      isBlank: () => read(row, col) === '',
      getRichTextValue: () => links.get(row + ':' + col) ?? null,
      setRichTextValue: link => {
        links.set(row + ':' + col, link);
        cell(row, col).setValue(link.text);
      },
      setValue: value => cell(row, col).setValues([[value]]),
      setValues: grid => grid.forEach((line, i) => {
        const target = values[row + i - 1] ??= [];
        line.forEach((value, j) => { target[col + j - 1] = value; });
      }),
      setNumberFormat: format => formats.set(row + ':' + col, format),
      createTextFinder: needle => ({
        matchEntireCell() { return this; },
        matchCase() { return this; },
        findAll: () => Array.from({ length: height }, (_, i) => row + i)
          .filter(position => read(position, col) === needle).map(position => ({ getRow: () => position })),
      }),
    };
  }
  return {
    values, formats, cell, getRange: cell, getName: () => name, getMaxColumns: () => 26,
    getLastRow: () => values.length, getMaxRows: () => max,
    insertRowsAfter: (_, count) => { max += count; },
    insertRowsBefore: (_, count) => { max += count; },
  };
}

function mockAppsScript(writes = true) {
  const fileNames = ['Config', 'Main', 'Customers', 'Attachments', 'Webhook'];
  const code = fileNames.map(name =>
    readFileSync(new URL(`../automation/google-apps-script/${name}.js`, import.meta.url), 'utf8')).join('\n');
  const cache = new Map();
  const folders = new Map();
  const sheets = new Map();
  const files = new Map();
  const controls = { lockHeld: false, loseRowResponse: false, loseFileResponse: false };
  const formatted = [];
  let sequence = 0;
  function createFolder(id) {
    const folder = { getId: () => id, children: new Map(), sheets: new Map() };
    folders.set(id, folder);
    return folder;
  }
  const root = createFolder('root');
  function createSheet(parent, name, headers) {
    const id = parent.getId() + '/' + name;
    const sheet = mockSheet(name);
    if (headers) sheet.cell(1, 1).setValues([headers]);
    sheets.set(id, sheet);
    parent.sheets.set(name, id);
    return id;
  }
  const { doPost } = runInNewContext(code + '\n;({ doPost })', {
    PropertiesService: { getScriptProperties: () => {
      const props = {
        APP_ENV: 'development', APPS_SCRIPT_SHARED_SECRET: secret, ENABLE_CUSTOMER_WRITES: String(writes),
        ROOT_FOLDER_ID: 'root', TIMEZONE: 'Europe/Paris',
      };
      return { getProperty: key => props[key], getProperties: () => props };
    } },
    Utilities: {
      Charset: { UTF_8: 'UTF-8' }, DigestAlgorithm: { SHA_256: 'SHA-256' },
      newBlob: value => ({ getBytes: () => Buffer.from(value) }),
      computeHmacSha256Signature: (value, key) => signedBytes(Buffer.from(sign(value, key), 'hex')),
      computeDigest: (_, value) => signedBytes(Buffer.from(sha(Buffer.from(value)), 'hex')),
      base64Decode: value => signedBytes(Buffer.from(value, 'base64')),
      formatDate: date => new Date(date.getTime() + 3600000).toISOString().slice(0, -1),
    },
    CacheService: { getScriptCache: () => ({ get: key => cache.get(key), put: (key, value) => cache.set(key, value) }) },
    LockService: { getScriptLock: () => ({
      tryLock() {
        if (controls.lockHeld) return false;
        controls.lockHeld = true;
        return true;
      },
      releaseLock() { controls.lockHeld = false; },
    }) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: value => ({ setMimeType: () => value }) },
    DriveApp: { getFolderById: id => folders.get(id) },
    Drive: { Files: {
      generateIds: () => ({ ids: ['file-' + ++sequence] }),
      get: id => {
        if (!files.has(id)) throw new Error('missing');
        return files.get(id);
      },
      create: (data, blob) => {
        assert.ok(!files.has(data.id), 'file create attempted twice for the same ID');
        const bytes = blob.getBytes();
        const stored = { ...data, bytes, size: bytes.length, sha256Checksum: sha(bytes) };
        files.set(data.id, stored);
        if (controls.loseFileResponse) throw new Error('file created before the response was lost');
        return stored;
      },
    } },
    SpreadsheetApp: {
      openById: id => ({ getSheets: () => [sheets.get(id)] }), flush() {},
      newRichTextValue: () => ({
        setText(text) { this.text = text; return this; },
        setLinkUrl(url) { this.url = url; return this; },
        build() { return { text: this.text, getLinkUrl: () => this.url }; },
      }),
    },
    Sheets: { Spreadsheets: { Values: { update: ({ values }, id, range, options) => {
      assert.equal(options.valueInputOption, 'RAW');
      sheets.get(id).cell(Number(/!A(\d+)/.exec(range)[1]), 1).setValues(values);
      if (controls.loseRowResponse) throw new Error('row inserted before the response was lost');
    } } } },
    getRootFolder_: () => root,
    findUniqueChildFolder_: (parent, name) => parent.children.get(name),
    getOrCreateChildFolder_: (parent, name) => {
      if (!parent.children.has(name)) parent.children.set(name, createFolder(parent.getId() + '/' + name));
      return parent.children.get(name);
    },
    findMonthlySpreadsheetFile_: (parent, name) => parent.sheets.has(name) ? { getId: () => parent.sheets.get(name) } : null,
    createMonthlySpreadsheetFile_: createSheet,
    getOrCreateMonthlySpreadsheet_: (parent, name) => parent.sheets.get(name) ?? createSheet(parent, name, [
      'ID Demande', 'Date de réception', 'Nom du client', 'Téléphone', 'Email', 'Entreprise', 'Profil', 'Commune',
      'Service', 'Type de demande', 'Description', 'Pièces jointes', 'Statut', 'Montant du devis',
      "Date d'intervention", 'Notes internes',
    ]),
    formatCustomerRows_: (sheet, row, count) => formatted.push([sheet.getName(), row, count]),
  });
  const post = contents => JSON.parse(doPost({ postData: {
    contents, length: Buffer.byteLength(contents), type: 'application/json; charset=utf-8',
  } }));
  const send = request => {
    const payload = JSON.stringify({ ...request, issuedAt: new Date().toISOString() });
    return post(JSON.stringify({ payload, signature: sign(payload) }));
  };
  return { post, send, sheets, folders, files, controls, formatted };
}

function sampleRequest(attachments = []) {
  return {
    schemaVersion: 1, action: 'register', requestId: randomUUID(), submissionDate: '2025-12-31T23:45:00.000Z',
    emailAcceptedAt: '2025-12-31T23:46:00.000Z',
    customer: { ...customer, nom: '=1+1', telephone: '0600000000', email: '', contactMode: 'telephone',
      entreprise: 'Fiction SARL', profil: 'entreprise' },
    labels: { besoin: 'Fibre optique', type: 'Installation', profil: 'Entreprise' },
    spam: { score: 0, suspicious: false }, attachments,
  };
}

test('registration reserves the Paris month, recovers lost writes and keeps customer text and manual fields', () => {
  const gas = mockAppsScript();
  const request = sampleRequest();
  gas.controls.lockHeld = true;
  assert.equal(gas.send(request).error, 'unavailable');
  assert.equal(gas.sheets.size, 0);
  gas.controls.lockHeld = false;
  gas.controls.loseRowResponse = true;
  assert.equal(gas.send(request).error, 'unavailable');
  const month = 'root/2026/01 - Janvier';
  const sheet = gas.sheets.get(month + '/Clients_2026_01');
  assert.equal(sheet.getLastRow(), 2);
  assert.deepEqual(sheet.values[1], [request.requestId, Date.parse('2026-01-01T00:45Z') / 86400000 + 25569,
    '=1+1', '0600000000', '', 'Fiction SARL', 'Entreprise', '06000', 'Fibre optique', 'Installation',
    customer.message, '', 'Nouveau']);
  assert.equal(sheet.formats.get('2:4'), '@');
  assert.equal(sheet.formats.get('2:8'), '@');
  assert.ok(sheet.getMaxRows() > 2);
  assert.equal(gas.formatted[0][1], 2);
  assert.equal(gas.folders.get(month + '/Pieces_jointes').children.size, 0);
  sheet.cell(2, 13).setValues([['Accepté', 150, '2026-01-18', 'Note fictive']]);
  gas.controls.loseRowResponse = false;
  assert.deepEqual(gas.send(request), { ok: true, status: 'existing', requestId: request.requestId, complete: true });
  assert.deepEqual(sheet.values[1].slice(12), ['Accepté', 150, '2026-01-18', 'Note fictive']);
  assert.equal(gas.send({ ...request, submissionDate: '2025-12-01T00:00:00.000Z' }).error, 'request-conflict');
  sheet.cell(1, 3).setValue('Incompatible');
  assert.equal(gas.send(sampleRequest()).error, 'incompatible-spreadsheet');
  assert.equal(sheet.getLastRow(), 2);
});

test('attachments verify bytes, recover a lost create, deduplicate and link the exact private request folder', () => {
  const gas = mockAppsScript();
  const request = sampleRequest([manifest, manifest]);
  const attachment = { schemaVersion: 1, action: 'attachment', requestId: request.requestId, index: 0,
    content: fixtureBytes.toString('base64') };
  assert.equal(gas.send(attachment).error, 'registration-required');
  assert.equal(gas.send(request).nextAttachment, 0);
  assert.equal(gas.send({ ...attachment, content: Buffer.alloc(fixtureBytes.length).toString('base64') }).error,
    'invalid-attachment');
  gas.controls.loseFileResponse = true;
  assert.equal(gas.send(attachment).error, 'unavailable');
  assert.equal(gas.files.size, 1);
  gas.controls.loseFileResponse = false;
  assert.equal(gas.send(request).nextAttachment, 0);
  assert.equal(gas.send(attachment).nextAttachment, 1);
  assert.equal(gas.send(attachment).nextAttachment, 1);
  assert.equal(gas.files.size, 1);
  assert.equal(gas.send({ ...attachment, index: 1 }).complete, true);
  assert.equal(gas.send(request).complete, true);
  const month = 'root/2026/01 - Janvier';
  const folder = gas.folders.get(month + '/Pieces_jointes').children.get(request.requestId);
  const stored = [...gas.files.values()];
  assert.deepEqual(stored.map(file => file.name), ['01-same.pdf', '02-same.pdf']);
  assert.ok(stored.every(file => file.parents[0] === folder.getId() && file.bytes.equals(fixtureBytes)));
  assert.equal(gas.sheets.get(month + '/Clients_2026_01').cell(2, 12).getRichTextValue().getLinkUrl(),
    'https://drive.google.com/drive/folders/' + folder.getId());
});

function mockOutbox(t, gas) {
  const cron = 'fictional-retry-secret-for-local-tests';
  Object.assign(process.env, {
    CUSTOMER_OUTBOX_ENABLED: 'true', SUPABASE_URL: 'https://fictional.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'fictional-database-role', CRON_SECRET: cron,
  });
  t.after(() => {
    process.env.CUSTOMER_OUTBOX_ENABLED = 'false';
    for (const key of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'CRON_SECRET']) delete process.env[key];
  });
  const jobs = new Map();
  const events = [];
  const controls = {
    googleDown: false, dbDown: false, loseAcceptance: false, loseFinish: false, forceGoogleError: null,
    googleAcknowledgement: null, googlePostDelay: 0,
  };
  const output = 'https://script.googleusercontent.com/macros/echo?fake=1';
  let acknowledgement;
  let now = Date.now();
  let googleCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.hostname === 'script.google.com') {
      googleCalls++;
      if (controls.googleDown) throw new Error('Google unavailable');
      if (controls.forceGoogleError) return Response.json({ ok: false, error: controls.forceGoogleError });
      const result = gas.post(options.body);
      if (!controls.googleAcknowledgement) return Response.json(result);
      acknowledgement = { result, signal: options.signal };
      if (controls.googlePostDelay) await setTimeout(controls.googlePostDelay);
      options.signal.throwIfAborted();
      return new Response(null, { status: 303, headers: { Location: output } });
    }
    if (url.href === output) {
      assert.equal(options.method, 'GET');
      assert.equal(options.redirect, 'manual');
      assert.equal(options.body, undefined);
      assert.equal(options.headers, undefined);
      assert.equal(options.signal, acknowledgement.signal);
      return controls.googleAcknowledgement(acknowledgement.result);
    }
    assert.equal(url.hostname, 'fictional.supabase.co');
    assert.equal(options.headers.Authorization, 'Bearer fictional-database-role');
    if (controls.dbDown) return new Response(null, { status: 503 });
    const op = url.pathname.split('ld_automation_')[1];
    const args = JSON.parse(options.body);
    const job = jobs.get(args.p_id);
    if (op === 'enqueue') {
      events.push('persist');
      assert.equal(args.p_request.emailAcceptedAt, undefined);
      jobs.set(args.p_request.requestId, {
        request: args.p_request, files: args.p_files, state: 'pending-smtp', due: now + 120_000,
      });
      return Response.json(true);
    }
    if (op === 'smtp') {
      events.push(args.p_outcome);
      if (controls.loseAcceptance) return new Response(null, { status: 503 });
      assert.equal(job.state, 'pending-smtp');
      job.state = { accepted: 'smtp-accepted', rejected: 'manual-review', ambiguous: 'ambiguous-smtp' }[args.p_outcome];
      job.accepted = args.p_accepted_at;
      job.due = now;
      return Response.json(true);
    }
    if (op === 'claim') {
      for (const item of jobs.values()) {
        if (item.due > now) continue;
        if (item.state === 'pending-smtp') item.state = 'ambiguous-smtp';
        if (item.state === 'automation-processing') {
          item.state = 'retry-required';
          item.due = now + 30_000;
        }
      }
      const item = [...jobs.values()].find(item => item.accepted && item.due <= now &&
        ['smtp-accepted', 'automation-pending', 'retry-required'].includes(item.state));
      if (!item) return Response.json(null);
      item.state = 'automation-processing';
      item.lease = randomUUID();
      item.due = now + 120_000;
      return Response.json({ lease: item.lease, request: { ...item.request, emailAcceptedAt: item.accepted } });
    }
    if (op === 'file' || op === 'finish') {
      assert.equal(job.state, 'automation-processing');
      assert.equal(args.p_lease, job.lease);
      if (op === 'file') return Response.json(job.files[args.p_index]);
      if (controls.loseFinish) return new Response(null, { status: 503 });
      job.state = {
        completed: 'completed', pending: 'automation-pending', review: 'manual-review',
        retry: 'retry-required', paused: 'retry-required',
      }[args.p_outcome];
      job.due = now + (args.p_outcome === 'retry' ? 30_000 : 0);
      job.code = args.p_code;
      if (job.state === 'completed') job.files = job.request = null;
      return Response.json(true);
    }
    assert.equal(op, 'review');
    if (args.p_action === 'list') {
      return Response.json([...jobs.entries()].filter(([, item]) => ['manual-review', 'ambiguous-smtp'].includes(item.state))
        .map(([request_id, item]) => ({ request_id, state: item.state })));
    }
    if (args.p_action === 'inspect') return Response.json({ state: job.state, code: job.code });
    if (args.p_action === 'retry' && job.accepted && ['manual-review', 'retry-required'].includes(job.state)) {
      job.state = 'automation-pending';
      job.due = now;
      return Response.json(true);
    }
    if (args.p_action === 'confirm-smtp' && job.state === 'ambiguous-smtp') {
      job.accepted = args.p_accepted_at;
      job.state = 'smtp-accepted';
      job.due = now;
      return Response.json(true);
    }
    return Response.json(false);
  });
  const headers = { Authorization: 'Bearer ' + cron, 'Content-Type': 'application/json' };
  const retryUrl = 'https://site.example.test/api/automation-retry';
  return {
    jobs, events, controls, moveTime: ms => { now += ms; }, googleCalls: () => googleCalls,
    run: () => runRetry({ request: new Request(retryUrl, { headers }) }),
    manage: async body => (await manageRetry({ request: new Request(retryUrl, {
      method: 'POST', headers, body: JSON.stringify(body),
    }) })).json(),
  };
}

test('durable flow persists before SMTP, retries temporary failures and partial uploads, and skips completed jobs', async t => {
  const gas = mockAppsScript();
  const outbox = mockOutbox(t, gas);
  let id;
  globalThis.testSmtpSend = message => {
    outbox.events.push('smtp');
    id = message.headers['X-Enquiry-Request-Id'];
    assert.equal(outbox.jobs.get(id).state, 'pending-smtp');
    return accepted;
  };
  const unauthorized = await runRetry({ request: new Request('https://site.example.test/api/automation-retry') });
  assert.equal(unauthorized.status, 401);
  assert.equal((await manageRetry({ request: new Request('https://site.example.test/api/automation-retry', {
    method: 'POST', body: '{}',
  }) })).status, 401);
  assert.equal((await submit({ nom: '' })).status, 422);
  assert.equal(outbox.jobs.size, 0);
  assert.equal((await submit({}, 2)).status, 200);
  assert.deepEqual(outbox.events, ['persist', 'smtp', 'accepted']);
  assert.equal(outbox.jobs.get(id).request.attachments[0].sha256, manifest.sha256);
  assert.equal(outbox.googleCalls(), 0);

  outbox.controls.googleDown = true;
  assert.equal((await (await outbox.run()).json()).status, 'retry');
  assert.equal(outbox.jobs.get(id).state, 'retry-required');
  assert.equal((await (await outbox.run()).json()).status, 'idle');
  outbox.controls.googleDown = false;
  outbox.moveTime(30_000);
  const responses = await Promise.all([outbox.run(), outbox.run()]);
  const statuses = await Promise.all(responses.map(async response => (await response.json()).status));
  assert.deepEqual(statuses.sort(), ['idle', 'pending']);
  assert.equal(gas.files.size, 1);

  outbox.controls.loseFinish = true;
  assert.equal((await outbox.run()).status, 503);
  assert.equal(outbox.jobs.get(id).state, 'automation-processing');
  assert.equal(gas.files.size, 2);
  assert.equal((await (await outbox.run()).json()).status, 'idle');
  outbox.controls.loseFinish = false;
  outbox.moveTime(120_000);
  assert.equal((await (await outbox.run()).json()).status, 'idle');
  outbox.moveTime(30_000);
  assert.equal((await (await outbox.run()).json()).status, 'completed');
  assert.equal(gas.files.size, 2);
  assert.equal(outbox.jobs.get(id).files, null);
  assert.equal((await (await outbox.run()).json()).status, 'idle');
  assert.deepEqual(outbox.events, ['persist', 'smtp', 'accepted']);
});

test('a slow registration with a lost acknowledgement is recovered as existing without resending SMTP', async t => {
  const gas = mockAppsScript();
  const outbox = mockOutbox(t, gas);
  const log = t.mock.method(console, 'error', () => {});
  let id;
  globalThis.testSmtpSend = message => {
    outbox.events.push('smtp');
    id = message.headers['X-Enquiry-Request-Id'];
    return accepted;
  };
  assert.equal((await submit()).status, 200);

  outbox.controls.googlePostDelay = 6000;
  outbox.controls.googleAcknowledgement = result => {
    assert.deepEqual(result, { ok: true, status: 'registered', requestId: id, complete: true });
    throw new TypeError('fictional sensitive error detail');
  };
  assert.equal((await (await outbox.run()).json()).status, 'retry');
  const job = outbox.jobs.get(id);
  assert.equal(job.state, 'retry-required');
  assert.equal(job.code, 'webhook-transport');
  assert.equal(job.request.requestId, id);
  const [, diagnostic] = log.mock.calls[0].arguments;
  assert.ok(diagnostic.elapsedMs >= 5000);
  assert.deepEqual(diagnostic, {
    requestId: id, action: 'register', stage: 'response-get', postStatus: 303, httpStatus: null,
    elapsedMs: diagnostic.elapsedMs, errorType: 'TypeError',
  });
  const sheet = [...gas.sheets.values()].find(item => item.getName().startsWith('Clients_'));
  assert.equal(sheet.getLastRow(), 2);
  assert.equal(sheet.values[1][0], id);

  outbox.controls.googlePostDelay = 0;
  outbox.controls.googleAcknowledgement = result => {
    assert.deepEqual(result, { ok: true, status: 'existing', requestId: id, complete: true });
    return Response.json(result);
  };
  outbox.moveTime(30_000);
  assert.equal((await (await outbox.run()).json()).status, 'completed');
  assert.equal(job.request, null);
  assert.equal(sheet.getLastRow(), 2);
  assert.deepEqual(outbox.events, ['persist', 'smtp', 'accepted']);
});

test('failed acknowledgements keep the job retryable and a saved attachment is reused on retry', async t => {
  const gas = mockAppsScript();
  const outbox = mockOutbox(t, gas);
  const log = t.mock.method(console, 'error', () => {});
  let id;
  globalThis.testSmtpSend = message => {
    outbox.events.push('smtp');
    id = message.headers['X-Enquiry-Request-Id'];
    return accepted;
  };
  assert.equal((await submit({}, 1)).status, 200);
  const job = outbox.jobs.get(id);
  for (const [reply, stage, httpStatus, errorType, code] of [
    [() => new Response(null, { status: 503 }), 'response-get', 503, 'HttpError', 'webhook-http'],
    [() => Response.redirect('https://script.googleusercontent.com/macros/echo?fake=2'),
      'response-get', 302, 'UnexpectedRedirect', 'webhook-redirect'],
    [() => new Response('<html>fictional</html>'), 'response-json', 200, 'SyntaxError', 'invalid-response'],
    [result => Response.json({ ...result, nextAttachment: 1 }), 'response-schema', 200, 'InvalidProgress', 'invalid-response'],
    [result => Response.json({ ...result, requestId: randomUUID() }), 'request-id', 200, 'RequestIdMismatch', 'invalid-response'],
  ]) {
    outbox.controls.googleAcknowledgement = reply;
    assert.equal((await (await outbox.run()).json()).status, 'retry');
    assert.equal(job.state, 'retry-required');
    assert.equal(job.code, code);
    const [, diagnostic] = log.mock.calls.at(-1).arguments;
    assert.deepEqual(diagnostic, {
      requestId: id, action: 'register', stage, postStatus: 303, httpStatus,
      elapsedMs: diagnostic.elapsedMs, errorType,
    });
    assert.equal(gas.files.size, 0);
    outbox.moveTime(30_000);
  }

  outbox.controls.googleAcknowledgement = result => result.status === 'attachment-saved'
    ? new Response(null, { status: 502 }) : Response.json(result);
  assert.equal((await (await outbox.run()).json()).status, 'retry');
  assert.equal(job.state, 'retry-required');
  assert.equal(job.files.length, 1);
  assert.equal(gas.files.size, 1);
  assert.equal(log.mock.calls.at(-1).arguments[1].action, 'attachment');

  outbox.controls.googleAcknowledgement = result => {
    assert.deepEqual(result, { ok: true, status: 'existing', requestId: id, complete: true });
    return Response.json(result);
  };
  outbox.moveTime(30_000);
  assert.equal((await (await outbox.run()).json()).status, 'completed');
  assert.equal(job.files, null);
  assert.equal(gas.files.size, 1);
  const sheet = [...gas.sheets.values()].find(item => item.getName().startsWith('Clients_'));
  assert.equal(sheet.getLastRow(), 2);
  assert.ok(sheet.cell(2, 12).getRichTextValue().getLinkUrl().endsWith('/' + id));
  assert.deepEqual(outbox.events, ['persist', 'smtp', 'accepted']);
});

test('definite rejection and ambiguous SMTP are ineligible until an operator verifies acceptance', async t => {
  const gas = mockAppsScript();
  const outbox = mockOutbox(t, gas);
  const warn = t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});
  let sends = 0;
  globalThis.testSmtpSend = () => { sends++; return { ...accepted, accepted: [], rejected: [recipient] }; };
  assert.equal((await submit()).status, 502);
  const [rejectedId] = outbox.jobs.keys();
  assert.equal(outbox.jobs.get(rejectedId).state, 'manual-review');
  assert.equal((await outbox.manage({ action: 'retry', requestId: rejectedId })).result, false);
  assert.equal((await (await outbox.run()).json()).status, 'idle');

  globalThis.testSmtpSend = () => { sends++; throw new Error('SMTP connection broke'); };
  assert.equal((await submit()).status, 502);
  assert.equal([...outbox.jobs.values()].at(-1).state, 'ambiguous-smtp');

  globalThis.testSmtpSend = () => { sends++; return accepted; };
  outbox.controls.dbDown = true;
  assert.equal((await submit()).status, 502);
  assert.equal(sends, 2);
  outbox.controls.dbDown = false;
  outbox.controls.loseAcceptance = true;
  assert.equal((await submit()).status, 200);
  const [id, job] = [...outbox.jobs.entries()].at(-1);
  assert.equal(warn.mock.calls[0].arguments[1].requestId, id);
  assert.equal(job.state, 'pending-smtp');
  outbox.moveTime(120_000);
  assert.equal((await (await outbox.run()).json()).status, 'idle');
  assert.equal(job.state, 'ambiguous-smtp');
  assert.equal(outbox.googleCalls(), 0);
  assert.ok((await outbox.manage({ action: 'list' })).result.some(item => item.request_id === id));
  assert.equal((await outbox.manage({ action: 'retry', requestId: id })).result, false);
  assert.equal((await outbox.manage({
    action: 'confirm-smtp', requestId: id, confirmed: true, acceptedAt: new Date().toISOString(),
  })).result, true);

  outbox.controls.forceGoogleError = 'incompatible-spreadsheet';
  assert.equal((await (await outbox.run()).json()).status, 'review');
  assert.deepEqual((await outbox.manage({ action: 'inspect', requestId: id })).result,
    { state: 'manual-review', code: 'incompatible-spreadsheet' });
  outbox.controls.forceGoogleError = null;
  assert.equal((await outbox.manage({ action: 'retry', requestId: id })).result, true);
  assert.equal((await (await outbox.run()).json()).status, 'completed');
  assert.equal(sends, 3);
});
