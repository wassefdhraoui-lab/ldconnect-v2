function getMonthlyStorage(date) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return getMonthlyStorageLocked_(date, getAutomationConfig_());
  } finally {
    lock.releaseLock();
  }
}

// Callers must already hold the script lock.
function getMonthlyStorageLocked_(date, config) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new Error('getMonthlyStorage requires a valid Date.');
  }
  const parts = config.monthFormatter.formatToParts(date);
  const year = parts.find(part => part.type === 'year').value.padStart(4, '0');
  const month = parts.find(part => part.type === 'month').value;
  const monthName = month + ' - ' + FRENCH_MONTHS[Number(month) - 1];
  const spreadsheetName = 'Clients_' + year + '_' + month;

  const root = getRootFolder_(config.rootFolderId);
  const yearFolder = getOrCreateChildFolder_(root, year);
  const monthFolder = getOrCreateChildFolder_(yearFolder, monthName);
  const spreadsheetId = getOrCreateMonthlySpreadsheet_(monthFolder, spreadsheetName, config.timeZone);
  const attachmentsFolder = getOrCreateChildFolder_(monthFolder, 'Pieces_jointes');
  return {
    rootFolderId: root.getId(),
    yearFolderId: yearFolder.getId(),
    monthFolderId: monthFolder.getId(),
    spreadsheetId,
    attachmentsFolderId: attachmentsFolder.getId(),
  };
}
