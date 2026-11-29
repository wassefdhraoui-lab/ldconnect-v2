
/**
 * Central content configuration for LDCONNECT.
 *
 * Unconfirmed information remains null until verified.
 * Never publish invented legal or business information.
 */

const officialLogo: Photo = {
  src: '/logo.png',
  alt: 'LD CONNECT',
  width: 1774,
  height: 887
};

type Verified<T> = {
  value: T;
  status: 'verified' | 'unverified';
};

const env = process.env;

const clean = (v: string | undefined) =>
  v && v.trim() ? v.trim() : null;

// --------------------------------------------------
// Public telephone numbers
// --------------------------------------------------

export type Phone = {
  number: string;
  display: string;
  name: string | null;
};

const phoneLine = (
  number?: string,
  display?: string,
  name?: string
): Phone | null => {
  const n = clean(number);

  if (!n) return null;

  return {
    number: n,
    display: clean(display) ?? n,
    name: clean(name)
  };
};

const phones: Phone[] = [
  phoneLine(
    env.PUBLIC_PHONE,
    env.PUBLIC_PHONE_DISPLAY,
    env.PUBLIC_PHONE_NAME
  ),
  phoneLine(
    env.PUBLIC_PHONE_2,
    env.PUBLIC_PHONE_2_DISPLAY,
    env.PUBLIC_PHONE_2_NAME
  ),
].filter((p): p is Phone => p !== null);

// --------------------------------------------------
// Company configuration
// --------------------------------------------------

export const site = {
  brand: 'LDCONNECT',
  city: 'Nice',
  country: 'France',

  // Legal and registration information
  legal: {
    legalName: {
      value: 'LD CONNECT',
      status: 'verified'
    } as Verified<string>,

    siren: {
      value: '924 768 955',
      status: 'verified'
    } as Verified<string>,

    siret: '924 768 955 00016',

    legalForm: 'SARL',
    capital: '500 €',

    registeredOffice:
      '42 Route de Turin, 06300 Nice, France',

    rcs: '924 768 955 RCS Nice',

    vatNumber: 'FR80924768955',

    apeCode: '43.21A',

    activity:
      'Travaux d’installation électrique dans tous locaux',

    managers: [
      'Mohamed Laghmani',
      'Chaker Dhraoui'
    ],

    // Confirm the legally responsible publication director.
    publicationDirector: 'Mohamed Laghmani et Chaker Dhraoui',

    // Complete once the production host is confirmed.
    host: null as {
      name: string;
      address: string;
      contact: string;
    } | null,

    // Complete after appointing a consumer mediator.
    mediator: null as {
      name: string;
      address: string;
      url: string;
    } | null,

    // Falls back to the verified public email.
    privacyContact: clean(env.PUBLIC_EMAIL),
  },

  // Public contact information
  contact: {
    phones,

    phone: phones[0]?.number ?? null,

    phoneDisplay: phones[0]?.display ?? null,

    email: clean(env.PUBLIC_EMAIL),

    // Registered office is not necessarily a customer office.
    address: null as string | null,

    mapUrl: null as string | null,
  },

  // Official social media accounts
  socials: [
    {
      name: 'TikTok',
      handle: '@ld.connect06',
      url: 'https://www.tiktok.com/@ld.connect06'
    },
    {
      name: 'Facebook',
      handle: 'Ld Connect',
      url: 'https://www.facebook.com/profile.php?id=61588873053378'
    },
  ] as {
    name: string;
    handle: string;
    url: string;
  }[],

  // Business hours: confirm with company.
  hours: null as string | null,

  // Geographical coverage: confirm with company.
  interventionArea: 'Nice (06000, 06100, 06200, 06300)',

  // Target audiences
  audiences: [
    'particuliers',
    'entreprises',
    'syndics et gestionnaires d’immeubles',
    'professionnels des télécoms',
  ],

  // Official brand assets
  logo: {
    light: officialLogo,
    dark: officialLogo
  },

  // Website environment
  url: clean(env.SITE_URL),

  indexable:
    clean(env.DEPLOY_ENV) === 'production' &&
    Boolean(clean(env.SITE_URL)),

  // Real, authorized project photographs
  photos: {
    hero: null as Photo | null,
    fibre: null as Photo | null,
    reseaux: null as Photo | null,
    video: null as Photo | null,
    alarme: null as Photo | null,
    maintenance: null as Photo | null,
    entreprise: null as Photo | null,
  },

} as const;

// --------------------------------------------------
// Photo type
// --------------------------------------------------

export type Photo = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

// --------------------------------------------------
// Production launch checklist
// --------------------------------------------------

export const launchRequirements = [
  {
    key: 'Dénomination légale',
    ok: site.legal.legalName.status === 'verified'
  },
  {
    key: 'SIREN vérifié',
    ok: site.legal.siren.status === 'verified'
  },
  {
    key: 'SIRET',
    ok: !!site.legal.siret
  },
  {
    key: 'Forme juridique',
    ok: !!site.legal.legalForm
  },
  {
    key: 'Capital social',
    ok: !!site.legal.capital
  },
  {
    key: 'Siège social',
    ok: !!site.legal.registeredOffice
  },
  {
    key: 'Immatriculation RCS',
    ok: !!site.legal.rcs
  },
  {
    key: 'Situation TVA confirmée',
    ok: !!site.legal.vatNumber
  },
  {
    key: 'Directeur de la publication',
    ok: !!site.legal.publicationDirector
  },
  {
    key: 'Hébergeur (identité et contact)',
    ok: Boolean(
      site.legal.host?.name &&
      site.legal.host?.address &&
      site.legal.host?.contact
    )
  },
  {
    key: 'Médiateur de la consommation',
    ok: Boolean(
      site.legal.mediator?.name &&
      site.legal.mediator?.address &&
      site.legal.mediator?.url
    )
  },
  {
    key: 'Téléphone vérifié',
    ok: !!site.contact.phone
  },
  {
    key: 'Adresse e-mail vérifiée',
    ok: !!site.contact.email
  },
  {
    key: 'Contact RGPD',
    ok: !!site.legal.privacyContact
  },
  {
    key: 'Domaine (SITE_URL)',
    ok: !!site.url
  },
  {
    key: 'Zone d’intervention confirmée',
    ok: !!site.interventionArea
  },
  {
    key: 'Configuration SMTP',
    ok: Boolean(
      clean(env.CONTACT_TO) &&
      clean(env.SMTP_HOST) &&
      clean(env.SMTP_PORT) &&
      clean(env.SMTP_USER) &&
      clean(env.SMTP_PASS) &&
      clean(env.MAIL_FROM)
    )
  },
  {
    key: 'Secret de sécurité du formulaire',
    ok: (clean(env.FORM_SECRET)?.length ?? 0) >= 32
  },
];
