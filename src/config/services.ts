/** The five service pages. `slug` doubles as the form category value. */
export type Service = {
  slug: string;
  number: string;
  name: string;
  short: string;
  nav: string;
};

export const services: Service[] = [
  {
    slug: 'fibre-optique',
    number: '01',
    name: 'Fibre optique',
    nav: 'Fibre optique',
    short: 'Pose, raccordement, soudure et recherche de défauts.',
  },
  {
    slug: 'reseaux-cablage',
    number: '02',
    name: 'Réseaux & câblage',
    nav: 'Réseaux & câblage',
    short: 'Prises réseau, câblage et organisation des connexions.',
  },
  {
    slug: 'videosurveillance',
    number: '03',
    name: 'Vidéosurveillance',
    nav: 'Vidéosurveillance',
    short: 'Caméras, enregistrement et accès à distance.',
  },
  {
    slug: 'alarme-securite',
    number: '04',
    name: 'Alarme & sécurité',
    nav: 'Alarme & sécurité',
    short: 'Détection d’intrusion, alarmes et judas connectés.',
  },
  {
    slug: 'maintenance-depannage',
    number: '05',
    name: 'Maintenance & dépannage',
    nav: 'Maintenance & dépannage',
    short: 'Diagnostic, réparation et remise en service.',
  },
];

export const serviceBySlug = (slug: string) => services.find((s) => s.slug === slug);
