function attachCustomerFileLocked_(request, config) {
  const registry = getCustomerRegistry_(config);
  const recordRow = findCustomerRow_(registry, request.requestId);
  if (!recordRow) throw new CustomerWriteError('registration-required');
  const record = registry.getRange(recordRow, 1, 1, CUSTOMER_REGISTRY_COLUMNS.length).getValues()[0];
  if (!record[4] || !record[5]) throw new CustomerWriteError('invalid-attachment');
  const state = JSON.parse(record[5]);
  const index = request.index;
  const entry = state.files[index];
  if (!entry || index > state.next || request.content.length !== 4 * Math.ceil(entry.sizeBytes / 3)) {
    throw new CustomerWriteError('invalid-attachment');
  }

  const bytes = Utilities.base64Decode(request.content);
  if (bytes.length !== entry.sizeBytes || sha256Attachment_(bytes) !== entry.sha256 ||
      attachmentMimeType_(bytes) !== entry.contentType) throw new CustomerWriteError('invalid-attachment');

  const sheet = customerSheet_(record[2]);
  const row = findCustomerRow_(sheet, request.requestId);
  if (!row) throw new CustomerWriteError('customer-row-missing');
  const parent = DriveApp.getFolderById(record[3]);
  const folder = state.folderId ? findUniqueChildFolder_(parent, request.requestId) :
    getOrCreateChildFolder_(parent, request.requestId);
  if (!folder || (state.folderId && state.folderId !== folder.getId())) {
    throw new CustomerWriteError('attachment-folder-conflict');
  }
  state.folderId = folder.getId();
  const name = String(index + 1).padStart(2, '0') + '-' + entry.filename;
  const cell = registry.getRange(recordRow, 6);
  const reserved = state.ids[index];
  if (!reserved) {
    state.ids[index] = Drive.Files.generateIds({ count: 1, space: 'drive' }).ids[0];
    cell.setValue(JSON.stringify(state));
    SpreadsheetApp.flush();
  }

  const id = state.ids[index];
  const fields = 'id,name,parents,mimeType,size,sha256Checksum,trashed';
  let stored;
  if (reserved) {
    try {
      stored = Drive.Files.get(id, { fields, supportsAllDrives: true });
    } catch {
      // Reuse the reserved ID even if the previous create response was lost.
    }
  }
  if (!stored) {
    stored = Drive.Files.create({ id, name, mimeType: entry.contentType, parents: [state.folderId] },
      Utilities.newBlob(bytes, entry.contentType, name), { fields, supportsAllDrives: true });
  }
  if (stored.trashed || stored.name !== name || stored.mimeType !== entry.contentType ||
      Number(stored.size) !== entry.sizeBytes || !stored.parents || !stored.parents.includes(state.folderId)) {
    throw new CustomerWriteError('attachment-file-conflict');
  }
  const checksum = stored.sha256Checksum || sha256Attachment_(DriveApp.getFileById(id).getBlob().getBytes());
  if (checksum !== entry.sha256) throw new CustomerWriteError('attachment-file-conflict');

  if (index === state.next) {
    state.next++;
    cell.setValue(JSON.stringify(state));
    SpreadsheetApp.flush();
  }
  return attachmentProgress_(request.requestId, 'attachment-saved', state, sheet, row);
}

function attachmentProgress_(requestId, status, state, sheet, row) {
  if (state.next < state.files.length) {
    return { ok: true, status, requestId, complete: false, nextAttachment: state.next };
  }
  const url = 'https://drive.google.com/drive/folders/' + state.folderId;
  const cell = sheet.getRange(row, 12);
  const existing = cell.getRichTextValue();
  if (!cell.getFormula() && existing && existing.getLinkUrl() === url) {
    return { ok: true, status, requestId, complete: true };
  }
  if (!cell.isBlank()) throw new CustomerWriteError('attachment-link-conflict');
  cell.setRichTextValue(SpreadsheetApp.newRichTextValue().setText('Pièces jointes').setLinkUrl(url).build());
  SpreadsheetApp.flush();
  const link = cell.getRichTextValue();
  if (!link || link.getLinkUrl() !== url) throw new Error('link-unconfirmed');
  return { ok: true, status, requestId, complete: true };
}

function sha256Attachment_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
    .map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
}

function attachmentMimeType_(bytes) {
  if (bytes.length < 12) return '';
  const prefix = bytes.slice(0, 12).map(byte => byte & 255);
  const ascii = String.fromCharCode(...prefix);
  if (prefix[0] === 255 && prefix[1] === 216 && prefix[2] === 255) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => byte === prefix[index])) return 'image/png';
  if (ascii.startsWith('RIFF') && ascii.endsWith('WEBP')) return 'image/webp';
  if (ascii.startsWith('%PDF-')) return 'application/pdf';
  if (ascii.slice(4, 8) === 'ftyp') {
    const brand = ascii.slice(8);
    if (/^(heic|heix|hevc|hevx|mif1|msf1|heim|heis)$/.test(brand)) return 'image/heic';
    if (brand === 'avif') return 'image/avif';
  }
  return '';
}
