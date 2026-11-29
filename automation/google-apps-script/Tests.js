function testCurrentMonthCreation() {
  requireAutomationDevelopment_();
  const date = new Date();
  const storage = getMonthlyStorage(date);
  const { timeZone } = getAutomationConfig_();
  const year = Utilities.formatDate(date, timeZone, 'yyyy');
  const month = Utilities.formatDate(date, timeZone, 'MM');
  verifyMonthlyStorage_(storage, year, month);
  console.log('Current month storage is available.');
}

function testRepeatedExecutionWithoutDuplicates() {
  requireAutomationDevelopment_();
  const date = new Date('2099-02-15T12:00:00Z');
  const first = getMonthlyStorage(date);
  const second = getMonthlyStorage(date);
  assertAutomation_(Object.keys(first).every(key => first[key] === second[key]),
    'Repeated execution changed the resource IDs.');
  verifyMonthlyStorage_(second, '2099', '02');
  console.log('Repeated execution reused the same storage.');
}

function testDifferentMonthCreation() {
  requireAutomationDevelopment_();
  const june = getMonthlyStorage(new Date('2099-06-15T12:00:00Z'));
  const july = getMonthlyStorage(new Date('2099-07-15T12:00:00Z'));
  assertAutomation_(june.yearFolderId === july.yearFolderId, 'Months should share a year folder.');
  assertAutomation_(june.monthFolderId !== july.monthFolderId &&
    june.spreadsheetId !== july.spreadsheetId &&
    june.attachmentsFolderId !== july.attachmentsFolderId, 'Months should have separate resources.');
  verifyMonthlyStorage_(june, '2099', '06');
  verifyMonthlyStorage_(july, '2099', '07');
  console.log('Different months have separate storage.');
}

function testDecemberToJanuaryTransition() {
  requireAutomationDevelopment_();
  const { timeZone } = getAutomationConfig_();
  const isParis = timeZone === 'Europe/Paris';
  // In Paris, 23:30 UTC on December 31 already falls in January.
  const december = getMonthlyStorage(new Date(isParis ? '2098-12-31T12:00:00Z' : '2098-12-30T12:00:00Z'));
  const january = getMonthlyStorage(new Date(isParis ? '2098-12-31T23:30:00Z' : '2099-01-02T12:00:00Z'));
  assertAutomation_(december.yearFolderId !== january.yearFolderId, 'January should use a new year folder.');
  verifyMonthlyStorage_(december, '2098', '12');
  verifyMonthlyStorage_(january, '2099', '01');
  console.log('December and January use the correct year folders.');
}

function testExistingSpreadsheetReuse() {
  requireAutomationDevelopment_();
  const config = getAutomationConfig_();
  const lock = LockService.getScriptLock();
  let existingId;
  let before;
  lock.waitLock(30000);
  try {
    const root = getRootFolder_(config.rootFolderId);
    const year = getOrCreateChildFolder_(root, '2099');
    const month = getOrCreateChildFolder_(year, '03 - Mars');
    const name = 'Clients_2099_03';
    const existing = findMonthlySpreadsheetFile_(month, name);
    existingId = existing ? existing.getId() : createMonthlySpreadsheetFile_(month, name);
    const fixtureRange = SpreadsheetApp.openById(existingId).getSheets()[0].getRange('A2');
    if (!existing) {
      fixtureRange.setValue('FICTITIOUS-REQUEST-001');
      SpreadsheetApp.flush();
    }
    before = JSON.stringify([fixtureRange.getValue(), fixtureRange.getFormula()]);
  } finally {
    lock.releaseLock();
  }

  const storage = getMonthlyStorage(new Date('2099-03-15T12:00:00Z'));
  assertAutomation_(storage.spreadsheetId === existingId, 'The existing spreadsheet was not reused.');
  const after = SpreadsheetApp.openById(existingId).getSheets()[0].getRange('A2');
  assertAutomation_(JSON.stringify([after.getValue(), after.getFormula()]) === before,
    'An existing customer field changed.');
  verifyMonthlyStorage_(storage, '2099', '03');
  console.log('The existing spreadsheet and its customer field were preserved.');
}

function verifyMonthlyStorage_(storage, year, month) {
  const root = getRootFolder_(getAutomationConfig_().rootFolderId);
  const yearFolder = findUniqueChildFolder_(root, year);
  assertAutomation_(yearFolder && yearFolder.getId() === storage.yearFolderId, 'Year folder mismatch.');
  const monthName = month + ' - ' + FRENCH_MONTHS[Number(month) - 1];
  const monthFolder = findUniqueChildFolder_(yearFolder, monthName);
  assertAutomation_(monthFolder && monthFolder.getId() === storage.monthFolderId, 'Month folder mismatch.');
  const spreadsheet = findMonthlySpreadsheetFile_(monthFolder, 'Clients_' + year + '_' + month);
  assertAutomation_(spreadsheet && spreadsheet.getId() === storage.spreadsheetId, 'Spreadsheet mismatch.');
  const attachments = findUniqueChildFolder_(monthFolder, 'Pieces_jointes');
  assertAutomation_(attachments && attachments.getId() === storage.attachmentsFolderId, 'Attachments folder mismatch.');
}

function assertAutomation_(condition, message) {
  if (!condition) throw new Error(message);
}

function testCustomerRegistration() {
  const request = customerTestRequest_([]);
  const result = sendCustomerTestRequest_(request);
  assertAutomation_(result.ok && result.status === 'registered' && result.complete, 'Registration failed.');
  const storage = getMonthlyStorage(new Date(request.submissionDate));
  const sheet = customerSheet_(storage.spreadsheetId);
  const row = findCustomerRow_(sheet, request.requestId);
  assertAutomation_(row > 1, 'Request was not found in the expected month.');
  const values = sheet.getRange(row, 1, 1, CUSTOMER_COLUMNS.length).getValues()[0];
  assertAutomation_(values[2] === '=1+1' && !sheet.getRange(row, 3).getFormula(), 'Name was not stored literally.');
  assertAutomation_(values[3] === '0600000000' && values[7] === '06000', 'Phone or postal code changed.');
  assertAutomation_(values[8] === 'Fibre optique' && values[9] === 'Installation', 'French labels changed.');
  assertAutomation_(values[11] === '' && values[12] === 'Nouveau' && values.slice(13).every(value => value === ''),
    'Initial link, status, or employee fields are incorrect.');
  const parent = DriveApp.getFolderById(storage.attachmentsFolderId);
  assertAutomation_(!findUniqueChildFolder_(parent, request.requestId), 'Unexpected individual attachment folder.');
  sheet.getRange(row, 13).setValue('Accepté');
  sheet.getRange(row, 16).setValue('Note de test fictive');
  SpreadsheetApp.flush();
  const retry = sendCustomerTestRequest_(request);
  assertAutomation_(retry.ok && retry.status === 'existing' && retry.complete, 'Identical retry failed.');
  assertAutomation_(findCustomerRow_(sheet, request.requestId) === row &&
    sheet.getRange(row, 13).getValue() === 'Accepté' &&
    sheet.getRange(row, 16).getValue() === 'Note de test fictive', 'Retry changed the employee fields.');
  const conflict = sendCustomerTestRequest_({
  ...request,
  submissionDate: '2001-03-15T12:00:00.000Z',
  emailAcceptedAt: '2001-03-15T12:01:00.000Z'
});

  assertAutomation_(
    conflict.ok === false && conflict.error === 'request-conflict',
    'Unexpected conflict response: ' + JSON.stringify(conflict)
);
  console.log('Fictional registration and safe retry verified.');
}

function testCustomerAttachmentRecovery() {
  requireAutomationDevelopment_();
  const bytes = Utilities.newBlob('%PDF-1.4\n%%EOF\n').getBytes();
  const file = { filename: 'example.pdf', contentType: 'application/pdf', sizeBytes: bytes.length,
    sha256: sha256Attachment_(bytes) };
  const request = customerTestRequest_([file, file]);
  const attachment = { schemaVersion: 1, action: 'attachment', requestId: request.requestId, index: 0,
    content: Utilities.base64Encode(bytes) };
  assertAutomation_(sendCustomerTestRequest_(request).nextAttachment === 0, 'Manifest was not registered.');
  assertAutomation_(sendCustomerTestRequest_({ ...attachment, content: 'AAAA' }).error === 'invalid-attachment',
    'Invalid attachment was accepted.');
  assertAutomation_(sendCustomerTestRequest_(attachment).nextAttachment === 1, 'First attachment was not saved.');
  assertAutomation_(sendCustomerTestRequest_(request).nextAttachment === 1, 'Progress was not preserved.');
  assertAutomation_(sendCustomerTestRequest_(attachment).nextAttachment === 1, 'Duplicate upload changed progress.');
  assertAutomation_(sendCustomerTestRequest_({ ...attachment, index: 1 }).complete === true,
    'Final upload did not complete the request.');
  const storage = getMonthlyStorage(new Date(request.submissionDate));
  const folder = findUniqueChildFolder_(DriveApp.getFolderById(storage.attachmentsFolderId), request.requestId);
  assertAutomation_(folder && folder.getName() === request.requestId, 'Attachment folder is missing.');
  const files = folder.getFiles();
  const names = [];
  while (files.hasNext()) {
    const stored = files.next();
    assertAutomation_(sha256Attachment_(stored.getBlob().getBytes()) === file.sha256, 'Stored file bytes changed.');
    names.push(stored.getName());
  }
  assertAutomation_(names.sort().join(',') === '01-example.pdf,02-example.pdf', 'Unexpected files in request folder.');
  const sheet = customerSheet_(storage.spreadsheetId);
  const link = sheet.getRange(findCustomerRow_(sheet, request.requestId), 12).getRichTextValue();
  assertAutomation_(link && link.getLinkUrl() === 'https://drive.google.com/drive/folders/' + folder.getId(),
    'The spreadsheet link does not point to the attachment folder.');
  console.log('Fictional attachments, resumed upload, and folder link verified.');
}

function requireAutomationDevelopment_() {
  if (getAutomationConfig_().appEnv !== 'development') {
    throw new Error('These write tests require APP_ENV=development.');
  }
}

function customerTestRequest_(attachments) {
  requireAutomationDevelopment_();
  if (PropertiesService.getScriptProperties().getProperty('ENABLE_CUSTOMER_WRITES') !== 'true') {
    throw new Error('These webhook write tests require ENABLE_CUSTOMER_WRITES=true in development.');
  }
  return {
    schemaVersion: 1, action: 'register', requestId: Utilities.getUuid().toLowerCase(),
    submissionDate: '2001-02-15T12:00:00.000Z', emailAcceptedAt: '2001-02-15T12:01:00.000Z',
    customer: { nom: '=1+1', contactMode: 'telephone', email: '', telephone: '0600000000', entreprise: '',
      profil: '', commune: '06000', besoin: 'fibre-optique', type: 'installation', message: 'Demande fictive de test.' },
    labels: { profil: '', besoin: 'Fibre optique', type: 'Installation' },
    spam: { score: 0, suspicious: false }, attachments,
  };
}

function sendCustomerTestRequest_(request) {
  const secret = (PropertiesService.getScriptProperties().getProperty('APPS_SCRIPT_SHARED_SECRET') || '').trim();
  const payload = JSON.stringify({ ...request, issuedAt: new Date().toISOString() });
  const contents = JSON.stringify({ payload, signature: webhookHmac_(payload, secret) });
  return JSON.parse(doPost({ postData: { contents, type: 'application/json' } }).getContent());
}
