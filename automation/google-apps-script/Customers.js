const CUSTOMER_REGISTRY_NAME = 'Customer_Request_Registry';
const CUSTOMER_REGISTRY_COLUMNS = ['Request ID', 'Fingerprint', 'Spreadsheet ID', 'Attachment parent ID', 'Row saved', 'Uploads'];

class CustomerWriteError extends Error {}

function getCustomerRegistry_(config) {
  const root = getRootFolder_(config.rootFolderId);
  const file = findMonthlySpreadsheetFile_(root, CUSTOMER_REGISTRY_NAME);
  const id = file ? file.getId() : createMonthlySpreadsheetFile_(root, CUSTOMER_REGISTRY_NAME);
  const sheets = SpreadsheetApp.openById(id).getSheets();
  if (sheets.length !== 1) throw new CustomerWriteError('incompatible-registry');
  const sheet = sheets[0];
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, CUSTOMER_REGISTRY_COLUMNS.length).setValues([CUSTOMER_REGISTRY_COLUMNS]);
    SpreadsheetApp.flush();
  }
  assertCustomerHeaders_(sheet, CUSTOMER_REGISTRY_COLUMNS, 'incompatible-registry');
  return sheet;
}

function assertCustomerHeaders_(sheet, columns, error) {
  if (sheet.getMaxColumns() < columns.length) throw new CustomerWriteError(error);
  const range = sheet.getRange(1, 1, 1, columns.length);
  const formulas = range.getFormulas()[0];
  if (!range.getValues()[0].every((value, index) => value === columns[index] && !formulas[index])) {
    throw new CustomerWriteError(error);
  }
}

function findCustomerRow_(sheet, requestId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const matches = sheet.getRange(2, 1, lastRow - 1, 1).createTextFinder(requestId)
    .matchEntireCell(true).matchCase(true).findAll();
  if (matches.length > 1) throw new CustomerWriteError('duplicate-request-id');
  return matches.length ? matches[0].getRow() : 0;
}

function customerSheet_(spreadsheetId) {
  const tabs = SpreadsheetApp.openById(spreadsheetId).getSheets();
  if (tabs.length !== 1) throw new CustomerWriteError('incompatible-spreadsheet');
  assertCustomerHeaders_(tabs[0], CUSTOMER_COLUMNS, 'incompatible-spreadsheet');
  return tabs[0];
}

// The registry reservation is committed before inserting the row. Retries use
// the stored destination even when the script timezone has changed.
function registerCustomerLocked_(request, config) {
  const registry = getCustomerRegistry_(config);
  const fingerprint = customerFingerprint_(request);
  let recordRow = findCustomerRow_(registry, request.requestId);
  let record;
  let sheet;
  if (recordRow) {
    record = registry.getRange(recordRow, 1, 1, CUSTOMER_REGISTRY_COLUMNS.length).getValues()[0];
    if (record[1] !== fingerprint) throw new CustomerWriteError('request-conflict');
    sheet = customerSheet_(record[2]);
  } else {
    const storage = getMonthlyStorageLocked_(new Date(request.submissionDate), config);
    sheet = customerSheet_(storage.spreadsheetId);
    record = [request.requestId, fingerprint, storage.spreadsheetId, storage.attachmentsFolderId, false,
      request.attachments.length ? JSON.stringify({ files: request.attachments, ids: [], next: 0 }) : ''];
    recordRow = reserveAppendRow_(registry);
    registry.getRange(recordRow, 1, 1, record.length).setValues([record]);
    SpreadsheetApp.flush();
  }

  let customerRow = findCustomerRow_(sheet, request.requestId);
  const existing = Boolean(customerRow);
  if (!customerRow) {
    if (record[4]) throw new CustomerWriteError('customer-row-missing');
    const row = reserveAppendRow_(sheet, true);
    customerRow = row;
    const customer = request.customer;
    const labels = request.labels || {};
    const localTime = Utilities.formatDate(new Date(request.submissionDate), config.timeZone, "yyyy-MM-dd'T'HH:mm:ss.SSS");
    const receipt = Date.parse(localTime + 'Z') / 86400000 + 25569;
    const values = [request.requestId, receipt, customer.nom, customer.telephone, customer.email, customer.entreprise,
      labels.profil || customer.profil, customer.commune, labels.besoin || customer.besoin,
      labels.type || customer.type, customer.message, '', 'Nouveau'];
    sheet.getRange(row, 2).setNumberFormat('dd/MM/yyyy HH:mm');
    sheet.getRange(row, 4).setNumberFormat('@');
    sheet.getRange(row, 8).setNumberFormat('@');
    SpreadsheetApp.flush();
    const tab = "'" + sheet.getName().replace(/'/g, "''") + "'";
    Sheets.Spreadsheets.Values.update({ values: [values] }, record[2], tab + '!A' + row + ':M' + row,
      { valueInputOption: 'RAW' });
  }
  if (!record[4]) {
    registry.getRange(recordRow, 5).setValue(true);
    SpreadsheetApp.flush();
  }
  const status = existing ? 'existing' : 'registered';
  if (!record[5]) return { ok: true, status, requestId: request.requestId, complete: true };
  return attachmentProgress_(request.requestId, status, JSON.parse(record[5]), sheet, customerRow);
}

function reserveAppendRow_(sheet, customerSheet) {
  const row = sheet.getLastRow() + 1;
  const max = sheet.getMaxRows();
  if (row >= max) {
    if (row === max && max > 1) sheet.insertRowsBefore(max, 100);
    else sheet.insertRowsAfter(max, 100);
    if (customerSheet) formatCustomerRows_(sheet, row, sheet.getMaxRows() - row + 1);
  }
  return row;
}

function customerFingerprint_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, canonicalCustomerJson_(value), Utilities.Charset.UTF_8)
    .map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
}

function canonicalCustomerJson_(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalCustomerJson_).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonicalCustomerJson_(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}
