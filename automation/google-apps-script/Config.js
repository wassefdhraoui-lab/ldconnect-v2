const FRENCH_MONTHS = Object.freeze([
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]);

const CUSTOMER_COLUMNS = Object.freeze([
  'ID Demande', 'Date de réception', 'Nom du client', 'Téléphone',
  'Email', 'Entreprise', 'Profil', 'Commune', 'Service', 'Type de demande',
  'Description', 'Pièces jointes', 'Statut', 'Montant du devis',
  "Date d'intervention", 'Notes internes',
]);

const CUSTOMER_STATUSES = Object.freeze([
  'Nouveau', 'Contacté', 'En attente', 'Devis envoyé', 'Accepté', 'Refusé',
  'Intervention planifiée', 'Terminé', 'Annulé',
]);

function getAutomationConfig_() {
  const properties = PropertiesService.getScriptProperties().getProperties();
  const required = ['ROOT_FOLDER_ID', 'TIMEZONE', 'APP_ENV'];
  const missing = required.filter(key => !properties[key] || !properties[key].trim());
  if (missing.length) {
    throw new Error('Missing Script Properties: ' + missing.join(', '));
  }

  const rootFolderId = properties.ROOT_FOLDER_ID.trim();
  const timeZone = properties.TIMEZONE.trim();
  const appEnv = properties.APP_ENV.trim();
  if (!/^[A-Za-z0-9_-]+$/.test(rootFolderId)) {
    throw new Error('ROOT_FOLDER_ID must contain a Drive folder ID.');
  }
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(appEnv)) {
    throw new Error('APP_ENV must be an environment name such as development.');
  }

  let monthFormatter;
  try {
    monthFormatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    throw new Error('TIMEZONE must be an IANA time zone such as Europe/Paris.');
  }
  return { rootFolderId, timeZone, appEnv, monthFormatter };
}
