# LDCONNECT — dossier de remise (privé)

Document interne, non publié. État au 17 septembre 2026. Envoi vers Contactldconnect06@gmail.com configuré et testé (texte et pièces jointes).

## 1. Pages réalisées

| Route | Page | État |
|---|---|---|
| `/` | Accueil | Terminée |
| `/fibre-optique` | Fibre optique | Terminée |
| `/reseaux-cablage` | Réseaux & câblage | Terminée |
| `/videosurveillance` | Vidéosurveillance | Terminée |
| `/alarme-securite` | Alarme & sécurité (avec sous-section judas connectés) | Terminée |
| `/maintenance-depannage` | Maintenance & dépannage | Terminée |
| `/entreprise` | L’entreprise | Terminée, zone d’intervention en attente |
| `/contact` | Contact et demande de devis | Terminée, envoi Gmail testé, pièces jointes |
| `/mentions-legales` | Mentions légales | Structure prête, informations légales manquantes |
| `/confidentialite` | Confidentialité | Rédigée, à faire relire |
| `/404` | Page introuvable | Terminée |
| `/robots.txt`, `/sitemap.xml`, `/og.png`, favicons | Techniques | Terminés |

Tous les liens et boutons internes sont connectés et vérifiés par `npm test`.

## 2. Ce qui fonctionne réellement

- **Navigation** : menu « Expertises » au clic, au toucher et au clavier (flèches, Échap, focus rendu) ; panneau mobile avec bouton « Fermer », piège de focus, Échap, contenu principal rendu inerte ; page courante signalée.
- **Barre mobile « Demander un devis »** sur les pages de service uniquement, avec réservation d’espace en bas de page. « Appeler » n’apparaît que si `PUBLIC_PHONE` est renseigné.
- **Formulaire** : présélection depuis les pages de service et l’accueil (`?besoin=…&type=…`), champ de contact affiché selon le choix, champ « Entreprise » affiché selon le profil, validation côté client puis côté serveur avec messages en français, résumé d’erreurs focalisé, conservation des saisies, état « Envoi en cours… », blocage des doubles envois, repli sans JavaScript (POST vers `/contact`).
- **Envoi** : par SMTP (nodemailer) vers `CONTACT_TO`, testé de bout en bout avec un serveur SMTP local puis en réel vers Gmail. L’expéditeur apparaît comme « Site LDCONNECT » ; l’adresse du visiteur est placée en Reply-To quand il choisit l’e-mail. Sans configuration, le serveur renvoie un échec et la page affiche le message d’échec : **aucun succès n’est simulé**.
- **Pièces jointes** (facultatives) : jusqu’à 10 fichiers JPG, PNG, WebP, HEIC ou PDF, 4 Mo au total (limite de 4,5 Mo par requête des fonctions Vercel), contrôlés côté client puis côté serveur par la signature du fichier (le type déclaré n’est pas pris pour argent comptant). Les limites sont définies une seule fois dans `src/lib/contact.ts` ; le texte d’aide, les messages d’erreur et le contrôle navigateur en découlent. C’est le total de 4 Mo, et non le nombre de fichiers, qui limite en pratique un visiteur qui joint des photos prises au téléphone. Elles sont transmises dans l’e-mail et ne sont pas stockées sur le serveur.
- **Anti-spam**, en quatre couches, toutes invisibles pour le visiteur et sans service tiers :
  1. **Pot de miel** : champ `site_web` masqué, que seuls les robots remplissent.
  2. **Jeton signé** (HMAC) lié au **bloc réseau** du visiteur (/24 en IPv4, /64 en IPv6) et valable de 2,5 s à 6 h. Le lien avec le réseau empêche de rejouer ailleurs un jeton récupéré une fois ; le bloc plutôt que l’adresse exacte évite de rejeter un visiteur dont l’IP mobile change pendant la saisie.
  3. **Limite par IP** : 5 envois par 15 minutes, fenêtre glissante, comptant les seules tentatives d’envoi (une erreur de saisie ne consomme rien).
  4. **Score de contenu** (`scoreSpam`) : liens, domaines dans le nom ou la commune, HTML/BBCode, alphabets non latins, termes caractéristiques, majuscules, caractères répétés. Au-delà du seuil, le message est **tout de même délivré** mais marqué : préfixe `[SPAM?]` dans l’objet, en-tête `X-Enquiry-Spam-Score`, motifs listés en fin de message. Un faux positif ne coûte donc jamais un vrai client ; il suffit de filtrer `[SPAM?]` dans la boîte de réception.

  S’y ajoute la protection d’origine intégrée à Astro. **`FORM_SECRET` est indispensable** : sans lui, aucun jeton n’est émis et le formulaire rejette tous les envois, silencieusement pour le visiteur.
- **Confidentialité** : aucun cookie, aucun traceur, aucune police externe, aucune carte intégrée, rien en stockage navigateur. Aucun bandeau de consentement n’est nécessaire en l’état.
- **Référencement** : titres et descriptions uniques, Open Graph, données structurées `LocalBusiness` limitées aux informations vérifiées (nom, ville), `noindex` + `robots.txt` bloquant tant que `DEPLOY_ENV=production` et `SITE_URL` ne sont pas définis.
- **Accessibilité** : lien d’évitement, un seul H1 par page, focus visible, libellés visibles, erreurs annoncées, cibles tactiles ≥ 44 px, `prefers-reduced-motion`, illustrations décoratives masquées. Contrastes vérifiés : cuivre sur blanc 6,1:1, gris-vert sur blanc chaud 5,6:1, bordures de champs en gris-vert (le gris de filet n’est utilisé que pour les séparateurs décoratifs).
- **Polices** : Barlow Condensed 600 et Public Sans 400/500/600, fichiers woff2 auto-hébergés (`public/fonts/`), licence SIL OFL jointe, latin et latin-étendu (accents).

## 3. Informations et éléments encore nécessaires

À renseigner dans `src/config/site.ts` (informations publiques) et `.env` (réglages privés, voir `.env.example`).

### Obligatoire avant mise en ligne
1. Dénomination légale exacte (« LD CONNECT » à confirmer) et forme juridique.
2. SIREN à vérifier (« 924 768 955 » fourni), numéro RCS, capital si société, TVA intracommunautaire ou mention de franchise.
3. Siège social et directeur de la publication.
4. Hébergeur : nom, adresse, contact.
5. **Médiateur de la consommation** désigné (nom, adresse, site). Ne sera jamais inventé ; le paragraphe reste en attente tant qu’il est vide.
6. Téléphone et adresse e-mail publics vérifiés (`PUBLIC_PHONE`, `PUBLIC_PHONE_DISPLAY`, `PUBLIC_EMAIL`).
7. Nom de domaine (`SITE_URL`) puis `DEPLOY_ENV=production` sur le site définitif uniquement.
8. Destination du formulaire : configurée localement (Gmail, mot de passe d’application). À reporter dans les variables d’environnement de l’hébergeur : `CONTACT_TO`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `FORM_SECRET`.
9. Zone d’intervention confirmée (`interventionArea`). Nice comme siège n’implique pas la couverture des Alpes-Maritimes.
10. Relecture juridique des mentions légales et de la politique de confidentialité ; confirmation des durées de conservation (la politique décrit des critères, pas de durées chiffrées).
11. Confirmation des publics (« particuliers, entreprises, syndics et gestionnaires, professionnels des télécoms », modifiables dans `site.audiences`).
12. Confirmation du processus de demande en trois étapes affiché sur l’accueil.
13. Conditions commerciales applicables au processus de vente réel (devis, CGV, informations précontractuelles pour les consommateurs) : hors périmètre du site, à confirmer avant lancement.

### Facultatif
- Horaires (`hours`), adresse publique et lien carte (`contact.address`, `contact.mapUrl`).
- Photographies réelles d’interventions, avec autorisation écrite (`site.photos.*`, avec texte alternatif). Sans photo, le motif de tracé est utilisé partout.
- Logo : fourni et intégré (voir section 7).
- Contact dédié pour les demandes RGPD (`legal.privacyContact`) s’il diffère de l’e-mail public.

## 4. Bloqueurs de lancement

`npm run checklist` imprime l’état courant. Aujourd’hui : 10 éléments bloquants (tous listés au point 3, section « Obligatoire »), la destination du formulaire étant réglée. En particulier :

- **Envoi du formulaire** : fonctionne en local ; à configurer sur l’hébergeur avec les mêmes variables.
- **Mentions légales incomplètes** : la page affiche un avertissement de finalisation. Bloqueur.
- **Médiateur de la consommation absent**. Bloqueur pour une clientèle de particuliers.
- **Aucune coordonnée publique** : le site reste utilisable (formulaire seul), mais aucun moyen de contact alternatif n’est proposé en cas d’échec.
- **Indexation désactivée** tant que le domaine n’est pas confirmé.

## 5. Exploitation

```
npm install
npm run build        # génère dist/ (pages statiques + serveur Node pour /contact et /api/contact)
npm run preview      # lance dist/server/entry.mjs (HOST/PORT via l’environnement)
npm test             # contrôles de bout en bout (Chromium + SMTP local), captures dans .test-output/
npm run checklist    # bloqueurs de mise en ligne
npm run assets       # régénère og.png et les icônes
```

## 6. Hébergement

**Hébergeur retenu : Vercel.** L’adaptateur `@astrojs/vercel` est choisi automatiquement quand la variable `VERCEL` est présente ; en local, le serveur Node autonome (`@astrojs/node`) reste utilisé pour `npm run preview` et `npm test`. Le déploiement se fait par l’intégration GitHub : `main` est la production, toute autre branche produit une prévisualisation. Il n’y a **pas** de branche `production` ; la distinction se fait par les variables `DEPLOY_ENV` et `SITE_URL`, pas par les branches.

**Offre à souscrire : Vercel Pro.** L’offre Hobby est gratuite mais réservée à un usage personnel et non commercial ; le site d’une entreprise relève de l’usage commercial et doit donc être hébergé sur une offre payante.

**Mentions légales.** L’hébergeur doit être nommé avec son adresse (point 4 de la checklist). L’entité est **Vercel Inc.** ; l’adresse postale exacte est à recopier depuis les pages légales de Vercel et **n’est pas reproduite ici de mémoire**.

**Variables d’environnement.** Elles sont lues à l’exécution (`process.env`) et **jamais inscrites dans le build** (vérifié : ni le mot de passe ni l’identifiant SMTP n’apparaissent dans `dist/`). Elles se saisissent dans l’écran des variables d’environnement de Vercel, pour l’environnement Production : `CONTACT_TO`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `FORM_SECRET`, `SITE_URL`, `DEPLOY_ENV`, et les coordonnées publiques `PUBLIC_*`.

**Limites connues de la plateforme :**

- La **limitation par IP est en mémoire du processus**. Sur des fonctions serverless, chaque instance a son propre compteur et un démarrage à froid le remet à zéro : il faut la voir comme un frein sur un client bruyant, pas comme un quota ferme. Une limite réellement partagée demanderait un stockage externe (Vercel KV, Upstash). Le jeton signé, le pot de miel et le score de contenu ne dépendent d’aucun état partagé et restent pleinement efficaces.
- Le **corps de requête est plafonné à 4,5 Mo**, d’où la limite de 4 Mo au total pour les pièces jointes. Aller au-delà demanderait un envoi direct vers un stockage objet, avec un lien dans l’e-mail plutôt que la pièce jointe elle-même.

## 7. Identité visuelle

Le logo officiel fourni par l’entreprise est utilisé tel quel : `public/logo.png` (en-tête, pied de page, image de partage) et `public/site-icon.png` (favicon, icône iOS, icône 512). Les icônes se régénèrent avec `npm run assets`. La palette du site (noir, bleu #1E78C8, gris froids) est dérivée de ce logo ; la devise « Connecter. Développer. Performer. » figure sur l’accueil. Le composant `Logo.astro` n’est qu’un repli si le fichier venait à manquer. Concept de conception interne : « Le tracé juste » (non affiché publiquement).
