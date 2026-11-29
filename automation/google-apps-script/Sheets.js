const CUSTOMER_SHEET_INITIALIZED = 'LD_CONNECT_CUSTOMER_SHEET_V1';
const GOOGLE_SHEETS_MIME_TYPE = 'application/vnd.google-apps.spreadsheet';

function findMonthlySpreadsheetFile_(monthlyFolder, name) {
  const files = monthlyFolder.getFilesByName(name);
  let match = null;
  while (files.hasNext()) {
    const file = files.next();
    if (file.isTrashed()) continue;
    if (file.getMimeType() !== GOOGLE_SHEETS_MIME_TYPE) {
      throw new Error('A file named "' + name + '" already exists with a different file type.');
    }
    if (match) throw new Error('Multiple spreadsheets named "' + name + '" in the monthly folder.');
    match = file;
  }
  return match;
}

function getOrCreateMonthlySpreadsheet_(monthlyFolder, name, timeZone) {
  const existing = findMonthlySpreadsheetFile_(monthlyFolder, name);
  const spreadsheetId = existing ? existing.getId() : createMonthlySpreadsheetFile_(monthlyFolder, name);
  initializeCustomerSpreadsheet_(SpreadsheetApp.openById(spreadsheetId), timeZone);
  return spreadsheetId;
}

function createMonthlySpreadsheetFile_(monthlyFolder, name) {
  return Drive.Files.create({
    name,
    mimeType: GOOGLE_SHEETS_MIME_TYPE,
    parents: [monthlyFolder.getId()],
  }, null, { fields: 'id', supportsAllDrives: true }).id;
}

function initializeCustomerSpreadsheet_(spreadsheet, timeZone) {
  if (spreadsheet.getDeveloperMetadata().some(entry => entry.getKey() === CUSTOMER_SHEET_INITIALIZED)) {
    return;
  }

  const sheets = spreadsheet.getSheets();
  if (sheets.length !== 1) return;
  const sheet = sheets[0];
  // Only repair blank sheets or sheets that contain a compatible partial header.
  if (sheet.getLastRow() > 1 || sheet.getLastColumn() > CUSTOMER_COLUMNS.length) return;

  const columnCount = CUSTOMER_COLUMNS.length;
  const existingColumns = Math.min(sheet.getMaxColumns(), columnCount);
  const existingHeader = sheet.getRange(1, 1, 1, existingColumns);
  const values = existingHeader.getValues()[0];
  const formulas = existingHeader.getFormulas()[0];
  if (values.some((value, index) => formulas[index] || (value !== '' && value !== CUSTOMER_COLUMNS[index]))) {
    return;
  }

  if (existingColumns < columnCount) {
    sheet.insertColumnsAfter(existingColumns, columnCount - existingColumns);
  }
  if (sheet.getMaxRows() < 2) sheet.insertRowsAfter(1, 1);

  spreadsheet.setSpreadsheetLocale('fr_FR');
  spreadsheet.setSpreadsheetTimeZone(timeZone);
  if (values.every(value => value === '')) {
    sheet.getRange(1, 1, 1, columnCount).setValues([CUSTOMER_COLUMNS]);
  } else {
    CUSTOMER_COLUMNS.forEach((label, index) => {
      if (values[index] === '' || index >= existingColumns) {
        sheet.getRange(1, index + 1).setValue(label);
      }
    });
  }
  formatCustomerSheet_(sheet, columnCount);

  // Record completion only after all formatting has been committed.
  SpreadsheetApp.flush();
  spreadsheet.addDeveloperMetadata(CUSTOMER_SHEET_INITIALIZED);
  SpreadsheetApp.flush();
}

function formatCustomerSheet_(sheet, columnCount) {
  const headerColor = '#17365D';
  const rowCount = sheet.getMaxRows();
  const table = sheet.getRange(1, 1, rowCount, columnCount);
  if (!sheet.getBandings().length) {
    table.applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, true, false)
      .setHeaderRowColor(headerColor);
  }
  sheet.getRange(1, 1, 1, columnCount)
    .setBackground(headerColor)
    .setFontColor('#FFFFFF')
    .setFontWeight('bold');
  sheet.setFrozenRows(1);
  if (!sheet.getFilter()) table.createFilter();

  const widths = [130, 155, 175, 135, 225, 155, 120, 150, 155, 155, 340, 200, 185, 150, 155, 320];
  widths.forEach((width, index) => sheet.setColumnWidth(index + 1, width));
  formatCustomerRows_(sheet, 2, rowCount - 1);
}

function formatCustomerRows_(sheet, firstRow, rowCount) {
  sheet.getRange(firstRow, 2, rowCount, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  sheet.getRange(firstRow, 4, rowCount, 1).setNumberFormat('@');
  sheet.getRange(firstRow, 8, rowCount, 1).setNumberFormat('@');
  sheet.getRange(firstRow, 11, rowCount, 1).setWrap(true);
  sheet.getRange(firstRow, 14, rowCount, 1).setNumberFormat('#,##0.00 "€"');
  sheet.getRange(firstRow, 15, rowCount, 1).setNumberFormat('dd/MM/yyyy');
  sheet.getRange(firstRow, 16, rowCount, 1).setWrap(true);

  const status = sheet.getRange(firstRow, 13, rowCount, 1);
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(CUSTOMER_STATUSES, true)
    .setAllowInvalid(false)
    .build();
  status.setDataValidations(status.getDataValidations().map(([existing]) => [existing || rule]));
}
