function getRootFolder_(rootFolderId) {
  try {
    const folder = DriveApp.getFolderById(rootFolderId);
    if (!folder.isTrashed()) return folder;
  } catch (error) {
    // Avoid including the configured ID in an access error.
  }
  throw new Error('ROOT_FOLDER_ID must identify an accessible, untrashed Drive folder.');
}

function findUniqueChildFolder_(parent, name) {
  const folders = parent.getFoldersByName(name);
  let match = null;
  while (folders.hasNext()) {
    const folder = folders.next();
    if (folder.isTrashed()) continue;
    if (match) throw new Error('Multiple folders named "' + name + '" in the same parent.');
    match = folder;
  }
  return match;
}

function getOrCreateChildFolder_(parent, name) {
  return findUniqueChildFolder_(parent, name) || parent.createFolder(name);
}
