# LDCONNECT — site web

Site vitrine et formulaire de demande de devis pour LDCONNECT (Nice) : fibre optique, réseaux et câblage courant faible, vidéosurveillance, sécurité électronique, maintenance.

Construit avec [Astro](https://astro.build) 7 : pages statiques pré-rendues, page de contact et API rendues par un petit serveur Node (adaptateur `@astrojs/node`).

## Démarrage

```
npm install
cp .env.example .env    # puis remplir
npm run dev             # http://localhost:4321
```

## Commandes

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Génère `dist/` |
| `npm run preview` | Lance le serveur de production local (`dist/server/entry.mjs`) |
| `npm test` | Contrôles de bout en bout (navigation, formulaire, envoi SMTP, mises en page) |
| `npm run check` | Vérification des types |
| `npm run checklist` | Liste des informations manquantes avant mise en ligne |
| `npm run assets` | Régénère `public/og.png` et les icônes |

## Où modifier le contenu

- `src/config/site.ts` — informations d’entreprise, coordonnées vérifiées, zone d’intervention, publics, photos. Tout ce qui vaut `null` est simplement omis des pages.
- `src/config/services.ts` — les cinq expertises (nom, numéro, description courte).
- `src/pages/*.astro` — textes de chaque page.
- `.env` — réglages privés (domaine, SMTP, secret du formulaire, coordonnées publiques). Jamais commité.

Voir `HANDOVER.md` pour l’état de livraison et les bloqueurs de lancement.

### Avis Google

Dans la fiche Google Business Profile officielle de LD CONNECT, ouvrir « Lire les avis », puis « Obtenir plus d’avis », et copier le lien. Vérifier que ce lien ouvre le formulaire d’avis de LD CONNECT, puis renseigner `GOOGLE_REVIEW_URL` et reconstruire le site. Les liens HTTPS `g.page/r/…/review` et `search.google.com/local/writereview?placeid=…` sont pris en charge. Le bouton s’affiche sur l’accueil et la page contact si le lien est valide et ouvre Google dans un nouvel onglet.
