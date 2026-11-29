# LD CONNECT frontend architecture and UI/UX audit

Source snapshot from 29 November 2026 in `C:\work\ldconnect-site`, on `feature/customer-automation` at `ec0819d`. This audit includes the existing local edits to `src/config/site.ts` and describes conditional UI from the code. Layouts are inferred from the CSS and markup. Live configuration, browser rendering, assistive technology and delivery were outside this read-only pass. See `PROJECT_CONTEXT.md` for the backend and deployment handover.

## Architecture and route map

LD CONNECT is a French-language marketing and enquiry website for a Nice-based installation and maintenance business. Astro renders HTML with plain CSS and small browser scripts written in TypeScript. `astro.config.mjs` uses `output: 'static'` and no trailing slash. Astro prerenders the public content and SEO endpoints. The Node or Vercel adapter serves the contact page and the two APIs on demand. There is no frontend framework, client-side router, component library, CSS framework, embedded map or review widget.

`src/layouts/Base.astro` imports `src/styles/global.css` once and renders the French document, title, description, robots policy, canonical when `SITE_URL` is set, Open Graph metadata, icons, font preloads and optional JSON-LD. The body renders a skip link, `Header`, focusable `main#contenu` with the page slot, `Footer` and optional `MobileCta`. `src/layouts/Service.astro` is the only intermediate layout. It receives service copy and metadata as props, resolves a service by slug and passes its quote link to `Base` for the mobile bar. Page and component styles are usually scoped by Astro. A few `:global(...)` rules intentionally reach child SVGs, links or the document.

| Route | Source | Layout and composition |
| --- | --- | --- |
| `/` | `src/pages/index.astro` | `Base` with `LocalBusiness` JSON-LD, `ServiceSymbol`, `Reviews`, `PhoneLinks`, `RoutingMotif` and `ClosingCta`. |
| `/fibre-optique` | `src/pages/fibre-optique.astro` | `Service → Base` with a fibre-specific note after the hero introduction. |
| `/reseaux-cablage` | `src/pages/reseaux-cablage.astro` | `Service → Base` with network-specific content. |
| `/videosurveillance` | `src/pages/videosurveillance.astro` | `Service → Base` with camera-specific content. |
| `/alarme-securite` | `src/pages/alarme-securite.astro` | `Service → Base` with a connected-door-viewer subsection after the scope list. |
| `/maintenance-depannage` | `src/pages/maintenance-depannage.astro` | `Service → Base` with troubleshooting and restoration content. |
| `/entreprise` | `src/pages/entreprise.astro` | `Base` with `Breadcrumb`, linked services, `RoutingMotif` or photo, and `ClosingCta`. |
| `/contact` | `src/pages/contact.astro` | On-demand `Base` page with `Breadcrumb`, conditional `PhoneLinks`, `ServiceSymbol` in radios, form and `Reviews`. Serves both GET and native form POST. |
| `/mentions-legales` | `src/pages/mentions-legales.astro` | `Base` with `Breadcrumb`, compact dark hero and narrow editorial body. Contents are publisher, hosting, activity, consumer mediation, copyright and privacy link. Displays incomplete notice and placeholders with current source values for host and mediator. |
| `/confidentialite` | `src/pages/confidentialite.astro` | `Base` with `Breadcrumb` and compact dark hero. The narrow body has 12 sections covering controller, collected data, purposes, automation, recipients, transfers, retention, security, cookies, rights, complaints and policy changes. Provider and retention tables use scoped styles. |
| `/404` and unmatched pages | `src/pages/404.astro` | `Base` with `noindex`, single dark section, error label and heading, home and contact buttons, decorative panel from 768 px. |
| `/robots.txt` and `/sitemap.xml` | `src/pages/robots.txt.ts`, `src/pages/sitemap.xml.ts` | Text/XML. Both use `site.indexable`. A production flag and nonempty `SITE_URL` enable indexing and populate the sitemap. The API prefix is disallowed on an indexable build. |
| `/api/contact` | `src/pages/api/contact.ts` | On-demand browser-facing multipart POST endpoint for enhanced form submissions. |
| `/api/automation-retry` | `src/pages/api/automation-retry.ts` | On-demand bearer-protected worker/operator API. The frontend has no link, control or script that calls it. |

`src/config/services.ts` holds the five service names, route slugs, short descriptions, navigation labels and two-digit numbers. The service list is reused in the home cards, company list, desktop and mobile navigation, footer, sitemap and contact choices. The slug is also a form value and an automation input. `src/config/site.ts` provides logo/photo descriptors, contact information, official social profiles, audiences, legal metadata and publish settings. `src/config/reviews.ts` supplies the optional review content and Google link. Static pages use build-time config. The on-demand page uses server config. Rebuild when updating static content or public settings.

## Reusable component inventory

All rows below refer to files in `src/components/`.

| Component | Props, consumers and responsibility |
| --- | --- |
| `Header.astro` | `currentPath` from `Base`. Sticky brand, desktop service disclosure, site links, quote CTA and mobile dialog. Depends on `site` and `services`. Uses `Logo` as a fallback and `ServiceSymbol` for each service. |
| `Footer.astro` | Global via `Base`. Brand and description, service navigation, configurable contact/social blocks, year, legal links. Uses `Logo`, `PhoneLinks` and `SocialIcon`. |
| `MobileCta.astro` | `href` from `Base`. Fixed bottom actions on the five service pages. Quote and optional primary phone. CSS hides it at desktop widths. |
| `Breadcrumb.astro` | Ordered `items` with labels and optional hrefs. Used by service layout, company, contact and legal/privacy pages. |
| `ClosingCta.astro` | Optional `heading`, `text`, `ctaLabel` and `ctaHref`. Used by home, company and all services. Dark CTA with a decorative `RoutingMotif` panel. Home/company use the default quote CTA; services supply their own text and preselection link. |
| `Faq.astro` | `items: { q, a }[]` and optional `heading`. Used by `Service`. Native independent disclosures with a rotating chevron and an autogenerated section heading ID. |
| `Logo.astro` | `variant: header / footer / mark` and `tone: light / dark`. Fallback vector for header/footer when the corresponding `site.logo` entry is absent. Footer variant includes the tagline. |
| `PhoneLinks.astro` | `variant: list / inline`, optional `linkClass`. Current callers in home repair, contact and footer use list. Outputs the configured phone lines with optional names and personalized accessible labels. |
| `Reviews.astro` | Optional `heading`, `duration` (60 seconds by default), `class`. Home and contact pass `bg-stone`. Renders review cards and/or the validated external review link. |
| `RoutingMotif.astro` | `variant: hero / panel / wide` and optional `class`. Home repair uses `wide`. Company fallback, 404 and closing CTA use `panel`. `hero` is implemented but has no current explicit caller, and every current caller passes a variant. |
| `ServiceSymbol.astro` | `service` selects one of six inline paths. Reused in home, service hero, company, desktop/mobile navigation and contact. |
| `SocialIcon.astro` | `name` and optional `size` (18). Maps Facebook/TikTok names to current-color SVG paths in the footer. Unknown names produce no icon. |

## Exact page section order

### Home

`src/pages/index.astro`

1. `.hero.on-dark.signal-surface` with brand and city, “Fibre optique, réseaux et sécurité électronique.”, lead, primary “Décrire mon projet” to `/contact`, text link “Voir les prestations” to `#besoin`, and a separate visual column. When `site.photos.hero` is empty the image is `/optical-section.svg`.
2. `#besoin` with “Quel est votre besoin ?” and five full-card links to the service pages in catalogue order. Each contains an icon badge, title, short description and arrow.
3. `Reviews`, conditionally rendered, then the scope section headed “Du passage des câbles aux essais de fonctionnement.” with a paragraph and four ruled points on preparation, installation, identification and testing.
4. A wrapped horizontal rule, then “Comment préparer votre intervention” with three numbered steps covering request, clarification/quote and agreed scope/date.
5. “Une installation à remettre en état ?” with description, secondary CTA to `/contact?besoin=maintenance-depannage`, optional direct phone list, and the desktop-only wide routing motif.
6. Default closing CTA “Parlons de votre installation.” and the shared footer. No fixed mobile CTA is requested by this page.

### Service layout and five route variations

`src/layouts/Service.astro` has this sequence on every service route.

1. Dark hero with breadcrumb `Accueil / Expertises / [service]`, service eyebrow, H1, two lead paragraphs, optional `after-intro` slot, contextual quote CTA and visual. A configured photo uses eager loading and async decoding. The current null photos fall back to the same network schematic frame with a different service glyph.
2. Surface “Dans quelles situations ?” with a five-item dash-bullet list.
3. “Ce que comprend l’intervention” with a ruled definition list. `after-included` inserts the alarm page's custom subsection here.
4. “Pour préparer votre demande” on a pale gradient with a short intro and four inputs to prepare, numbered `01` through `04` in CSS.
5. Centered FAQ with three native closed-by-default `details` items.
6. Dark shared closing CTA with the same label and destination as the hero CTA. Shared footer, plus the fixed service CTA below 1024 px. All these quote links preselect `besoin`; the layout does not supply `type`.

| Service source | Hero / CTA | Scope rows in order and special content |
| --- | --- | --- |
| `src/pages/fibre-optique.astro` | “Installation et dépannage de fibre optique.” / “Décrire mon besoin en fibre optique” | Cable routing and installation, subscriber connection/PTO, fusion splicing, enclosures/fibre management, measurements/faults, associated routing work. Hero note explains activation depends on the internet provider. FAQ covers PTO, activation and fibre repair. |
| `src/pages/reseaux-cablage.astro` | “Des connexions réseau jusqu’à vos équipements.” / “Préparer mon installation réseau” | Cable runs, network outlets, patching, equipment, labeling and organization, diagnosis and repair. FAQ covers patching, Wi-Fi and IT scope. |
| `src/pages/videosurveillance.astro` | “Installer ou remettre en état vos caméras.” / “Décrire mon projet de vidéosurveillance” | Indoor/outdoor cameras, IP and cabling, recording, network/remote access, screens, maintenance and expansion. FAQ covers phone access, monitored surveillance and filming public/common areas. |
| `src/pages/alarme-securite.astro` | “Alarmes, détection et judas connectés.” / “Décrire mon besoin en sécurité” | Control panel/keypads, detectors, sirens, configuration/commissioning, diagnosis/replacement. Then a white bordered “Judas connectés” panel titled “Voir qui sonne, sans ouvrir.” with two paragraphs. FAQ covers deterrence, existing alarms and police/monitoring. |
| `src/pages/maintenance-depannage.astro` | “Identifier la panne. Remettre l’installation en service.” / “Signaler un dysfonctionnement” | Preventive maintenance, corrective maintenance, fault finding, cables/equipment replacement, checks/restoration. FAQ covers preparations, passwords/access codes and third-party installations. |

### Company

`src/pages/entreprise.astro` opens with breadcrumb and dark “LDCONNECT, à Nice.” hero, three text paragraphs, and `site.photos.entreprise` or panel motif. Next are “Domaines d’intervention” with the five linked icon/name/description rows, “Pour qui ?” with audiences and scope limits, “Zone d’intervention” with the configured Nice coverage or the generic locality prompt and a contact link, then the default closing CTA and footer. The working tree specifies Nice and postal codes. The range is content in `site.ts` and is not inferred from geolocation. No map or fixed mobile CTA is rendered on this page.

### Contact and quote

`src/pages/contact.astro` renders a breadcrumb and compact dark hero with the H1 “Contact et demande de devis,” explanatory lead and a conditional “Nous joindre directement” aside for configured phones/email. The main wrapper has either the form or a success panel with a checkmark, heading, follow-up text and home link. Reviews follow that wrapper, and an inert template holds the enhanced form's generic failure content. The footer is shared. There is no fixed mobile action bar here.

The form is a single view. Its order is hidden token and honeypot, error/status region, required-field legend, service choices, request type, client profile/company alongside intervention locality when space permits, project description alongside attachments, contact section with name and channel, then privacy copy and submit button with a note that the form does not reserve a visit.

### Header, navigation and footer

| Surface | Exact grouping and links |
| --- | --- |
| Sticky header | Home-linked raster wordmark or inline fallback, desktop primary nav where applicable, “Demander un devis” linking to `/contact` on all widths, and a mobile menu trigger below 1024 px. |
| Desktop nav | `Expertises` button reveals all five service links with icon, name and short description. The next top-level items are `L’entreprise` and `Contact`. A matching service underlines the dropdown toggle and marks the service link. The home logo and exact page links use `aria-current` when active. |
| Mobile nav | Native modal `dialog`. Header contains “Menu” and “Fermer”. Next are five service icon/title links, a divider, Accueil/L’entreprise/Contact, then quote CTA and optional `tel:` action for the first configured phone. The dialog omits service descriptions. |
| Footer upper grid | Column 1 contains the logo, scope and city. Column 2 is “Expertises” with the five service links. Column 3 is “Contact” with configured phones/email/address/map/hours, a city/country fallback, quote link, then optional “Suivre LDCONNECT” with TikTok and Facebook links from `site.socials`. |
| Footer lower row | Rule, copyright year and brand/city, then `/mentions-legales` and `/confidentialite`. The two groups can wrap. |

## Design system in source

### Tokens and surfaces

`src/styles/global.css:45` is the root stylesheet. The alias names are retained here so a redesign can find their callers.

| Token | Value | Role |
| --- | --- | --- |
| `--c-bg`, `--c-white`, `--c-ink` | `#E4EFF7`, `#FFFFFF`, `#0B2039` | Pale main canvas, white cards, navy foreground/dark canvas. |
| `--c-accent`, `--c-accent-dark` | `#1167A2`, `#123D68` | Links, standard primary controls, nav/form emphasis and darker hover. |
| `--c-stone`, `--c-surface` | `#D3E6F3`, `#EDF5FB` | Alternating backs, light cards and icon treatments. |
| `--c-muted`, `--c-rule`, `--c-error` | `#455B70`, `#AEC6D8`, `#B3261E` | Secondary text, rules/outlines, validation. |
| `--c-cyan`, `--c-tech`, `--c-silver` | `#00B8D9`, `#168FE0`, `#A9BDD1` | Dark primary/action highlights, contact form top rule, footer text. |
| `--max`, `--gutter` | `1240px` and `20px`, then `40px` at 768 and `56px` at 1024 | `.wrap` is 100% wide and capped at max plus two gutters, with inline padding. |
| `--s-1` to `--s-8` | `.5rem, .75rem, 1rem, 1.5rem, 2rem, 3rem, 4rem, 6rem` | Shared spacing scale. Roughly 8, 12, 16, 24, 32, 48, 64, 96 px at a 16 px root. |
| `--section-space` | `clamp(2.75rem, 5vw, 4.5rem)` | Recurring 44–72 px vertical section padding per edge. `.section--tight` uses `--s-6`. |
| `--radius`, `--t`, `--header-height` | `7px`, `160ms ease`, `68px` then `76px` at 1024 | Corners, shared transition, sticky anchor offset. |

| Surface | Source styling |
| --- | --- |
| Global canvas | `html` and `body` are navy, `main` pale blue and flex-grow. `Base.astro` sets an early inline navy background and a navy theme color. `.on-dark` flips foreground/background and sets muted/eyebrow text to `#BCD3E6`. |
| Pale sections | `.bg-stone` uses a 114° linear gradient from stone to main background. `.bg-surface` is flat. `.signal-surface` overlays a radial glow at 95% / 70% and 36 px crossed grid on navy, with a 1 px `#416781` bottom rule. Its lead default is `#D2E4F3`. |
| Home hero | `src/pages/index.astro:142` replaces the signal backdrop with a radial glow (`#18537f99`), navy horizontal shading, two 36 px grid gradients (`#608fad12`) and a 115° navy-to-`#123d68` gradient. The eyebrow has a 2.3 rem cyan line. |
| Header and menu | `Header.astro:84` uses a 110° navy-to-`#102f50` gradient, `#365672` border, `0 6px 18px #06182a26` shadow. Dropdown uses `#102e4c`, `#416781` border, `0 16px 28px #06172866` shadow. Modal is a 155° `#123452`-to-navy gradient with `#051323b8` backdrop. Active service rows use `#1a456a` and a 3 px inset cyan bar. |
| Footer | `Footer.astro:65` uses a 155° `#102f50`-to-`#091b30` gradient, `#365672` top rule and `#35516a` bottom separator. Silver text and standard pale links sit on the dark gradient. |
| Service art and notice | `Service.astro:108` uses a `#18476d`-to-navy radial panel with a `#416781` frame. Fibre note uses `#123D68` fill and cyan left rule. The alarm wall panel uses white and a rule border. Company/404/closing motifs override CSS color tokens locally. |
| Contact | `contact.astro:263` uses a surface card with rule border and 3 px tech-blue top rule. The success panel has a 4 px accent left edge. Controls use `#F7FBFE` fill/`#6C8AA4` border. Choices hover `#E4F1FA` and use `#D9EEF9`, accent border and 1 px inset accent shadow when selected. Error surface is `#FCEEEB` with `#E4A8A1` border and a 4 px error edge. File box uses a dashed control border. |
| Reviews | `Reviews.astro:85` uses white cards, rule outlines, filled accent stars, pale inactive stars and a horizontal mask from transparent to opaque at 6%, then out after 94%. The Google button has a 1 px accent border. Invite-only mode uses horizontal rules and 2 rem block padding. |

Most surfaces are flat and use 1 px borders. Buttons use 2 px borders except specific overrides. Focus defaults to a 3 px outline with a 3 px offset, changes to pale on dark surfaces and to cyan in the header. The visual system also uses 4 px small icon corners, `.7rem` on home card badges, circular progress/signal details, and the explicit shadows in the table.

### Type, spacing and controls

| Rule | Exact sizing and style |
| --- | --- |
| `--f-head` / `--f-body` | Barlow Condensed 600 and Public Sans 400/500/600. The former falls back to Arial Narrow, Helvetica Neue, Arial, sans-serif. Body falls back to Segoe UI, Helvetica, Arial, sans-serif. Local Latin and Latin Extended WOFF2 faces use `font-display: swap`. |
| Body and lead | Body `1.0625rem` then `1.125rem` at 768, weight 400, line-height 1.6. `.lead` is `1.125rem` then `1.25rem`, line-height 1.55, max `34em`. Generic `.measure` is `36em`. |
| Headings | Shared heading weight 600, Barlow, balanced wrapping, letter-spacing `-.005em`. `.h1` `clamp(2.75rem, 2rem + 3.6vw, 4.75rem)` / 1.02. `.h2` `clamp(2rem, 1.5rem + 2vw, 2.875rem)` / 1.05. `.h3` `clamp(1.5rem, 1.3rem + .8vw, 1.875rem)` / 1.1. `.h-service` `clamp(1.75rem, 1.4rem + 1.4vw, 2.5rem)` / 1.02. |
| Overrides | Home H1 is Public Sans with `clamp(2.7rem, 4.8vw, 4.65rem)`, tracking `-.057em` and `13ch` max. Home card labels fix `.h-service` at `1.75rem`. Service H1 uses `clamp(2.65rem, 1.85rem + 3vw, 4.45rem)`. Contact group titles use Barlow 600 `clamp(1.55rem, 1.35rem + .6vw, 1.9rem)` / 1.12. Privacy subheads use `1.125rem`/600. |
| Secondary type | `.small` `.9375rem` / 1.5, `.eyebrow` `.9375rem`/500 with `.04em` tracking. Breadcrumbs `.9375rem`. Footer, service/card descriptions, inputs and labels are generally `1rem`. Form help/errors and radio labels are `.9375rem`. File picker/list `.875rem`. Nav uses `1rem`, dropdown/mobile links `.975rem`, dropdown descriptions `.875rem`. |
| Containers | Inner hero `.page-hero__text` max `36em`. Hero art max 420 px by default and aspect 2 below 768, changing to 600:440 at 768. The service layout removes the small-screen art max. Legal prose container sets `--max: 780px`. Service FAQ max content 880 px plus gutters, answer max 38em. Contact uses the regular max content, with fluid `.875–2.5rem` panel padding and `58ch` privacy copy. |
| Rhythm | `.stack` and `.mt-2` through `.mt-6` use the spacing tokens. Standard divided content uses `.grid-2`, which adds a 5:7 split at 768 px, with a 4 rem column gap. Legal prose has 1 em block rhythm and larger heading margins. Inner heroes use `--s-3` top and `--section-space` bottom, compact heroes `clamp(1.75rem, 3.5vw, 3rem)` bottom. |
| Buttons | `.btn` is inline-flex, `.5em` gap, 48 px minimum height, `.7em 1.3em` padding, 7 px radius, 2 px border and 600 `1.0625rem` / 1.2. Standard primary is blue/white then darker blue on hover. Dark primary is cyan/navy then `#69dfef` on hover. Secondary is outlined and reverses fill on hover. Disabled uses 0.7 opacity and progress cursor. |
| Links, targets and icons | `.link` is bold, underlined at 2 px and padded `.4em` vertically. Menu trigger and review pause are 44 px minimum, nav links and inputs 46 px, FAQ summary and service choices 56 px minimum, mobile service choices 78 px at narrow widths. Service glyphs are 32 px normally and 21 px in the nav/contact badges. SVG sizes and arrows are set locally. |

The CSS uses native radio, select, file and disclosure controls, with limited custom decoration. Borders, filled selection, visible focus and text links convey state alongside color. The code has no dark-mode theme switch. The focus outline and help/error associations are deliberate parts of the system.

## Responsive behavior

Widths below are CSS viewport pixels. Rules are cumulative and mix global breakpoints with page-level intrinsic layout changes.

| Breakpoint and source | Change |
| --- | --- |
| `≤460` in `contact.astro` | Submit button fills its action column. |
| `≤480` in `confidentialite.astro` | Tables use `.9375rem` text. |
| `≤559` in `contact.astro` | Service option cards are at least 78 px tall, radio top right and choice text across the second row. Choice groups still have two cards across. |
| `≥620` in `index.astro` | Home service cards go from one to two columns. A fifth card creates an incomplete row. |
| `≥660` in `contact.astro` | Client/locality, description/attachments and name/channel pairs become two equal columns. |
| `≥740` in `contact.astro` | Service chooser becomes 3 columns and request types 4. Contact channel choices remain 2. |
| `≤767` / `≥768` | Service-specific art sizing on narrow screens ends. Global gutter becomes 40 px, body/lead scale up, common inner hero becomes 7:5, and common `.grid-2` becomes 5:7. Footer becomes three columns (1.4:1:1). Homepage steps become three columns. Service scope rows and door-viewer panel split 5:7. `ClosingCta` and 404 reveal their 7:5 panel layouts. Wide `RoutingMotif` becomes 200 px tall, and header CTA increases from 14 to 16 px text. |
| `≤799` / `≥800` in `index.astro` | Home hero changes from a vertical stack with max 28 rem art and 1 rem bottom padding to a 1:1.06 split with art up to 680 px. |
| `≥820` in `contact.astro` | Privacy copy and send action become `1fr auto` columns. |
| `≥900` in `contact.astro` | Contact introduction becomes 2.5:1, and description/attachments become 3:2. |
| `<1024` and `≥1024` | Service pages below 1024 show the fixed mobile CTA. `Base.astro` reserves `76px + env(safe-area-inset-bottom)` up to 1023.98. At 1024 the gutter becomes 56 px, header height becomes 76 px, logo reaches 66 px, desktop nav replaces the menu trigger, and the service bar hides. The home repair motif appears in a 1:1 grid. Fallback header logo also switches size. |
| `≥1100` in `index.astro` | Home service cards switch directly from two columns to five. |
| Media preferences | Fine-pointer devices disable page overscroll. Reduced motion disables smooth scroll and strongly shortens general transitions/animations, with component overrides for drawer, motif, reviews and spinner. |

On a narrow phone, the header contains logo, quote CTA and menu trigger. Hero copy stacks over its visual, service cards are one column on home, and the contact page is a vertically ordered form with 2-up radio choices. On a portrait tablet around 768 px, the menu remains mobile and the service bar remains fixed, but the inner pages and footer already use desktop-like grids. The homepage hero stays stacked until 800 px. At 1024–1099 px, desktop navigation and art variants are active but the homepage cards still occupy a 2-column grid. On wider desktop the content caps at 1240 px inside gutters and homepage services fit one 5-column row.

## Visual assets

PNG dimensions below were read from the file headers. SVG dimensions refer to source view boxes or declared sizing.

| Asset or source | Size and use |
| --- | --- |
| `public/logo.png` | 1774 × 887, 438,744 bytes. Official raster used for both `site.logo.light` and `site.logo.dark`. Header renders at 54/66 px height and footer at 106 px with lazy loading and negative margins. Header uses an empty image alt inside the named home link. Footer uses the configured alt. |
| `public/site-icon.png` | 887 × 569, 355,757 bytes. Brand source for icon generation. `Base.astro` links the generated files. |
| `public/favicon-32.png`, `public/apple-touch-icon.png`, `public/icon-512.png` | 32 × 32, 180 × 180 and 512 × 512. `scripts/icons-from-logo.mjs` sets a transparent background for the 32/512 variants and `#050608` for Apple. |
| `public/og.png` | 1200 × 630, supplied by `Base.astro` for social sharing. `scripts/assets.mjs` renders a separate fixed canvas with local fonts, brand and a routing motif using Chromium. `npm run assets` runs the OG and icon scripts. |
| `public/optical-section.svg` | View box 660 × 450. Home hero fallback and high-priority image. Shows a diagonal cutaway cable, blue/cyan/light and copper-toned fibre strands, layered jacket/foil/core gradients, glow, technical guide lines and the labels “Gaine extérieure” and “Fibres optiques.” The image has an HTML alt description. |
| `src/components/RoutingMotif.astro` | Three orthogonal tracks and terminations. `wide` is 1200 × 240 with `preserveAspectRatio="none"` and 140/200 px CSS heights. `panel` and `hero` use 600 × 520 with respective CSS max widths 420/560 px. Decorative and hidden from assistive technology. |
| `src/layouts/Service.astro:47` | Inline 360 × 240 schematic on a radial panel with tracks, dashed ring, cyan endpoints and a service symbol in a central 100 × 100 rounded frame. Default image for the five service pages. |
| `src/components/ServiceSymbol.astro` | Six 24 × 24 path definitions for fibre traces, network ports, camera, shield, diagnostic waveform, and unknown-service question mark. Inline monochrome current-color stroke, round caps and joins. |
| `src/components/Logo.astro` | 230 × 200 fallback vector based on the supplied artwork. Silver L with tone-dependent gradient, blue D, blue traces, and separate text wordmark. Header/footer/mark variants render different sizing and copy. The script that builds the OG image also contains a copy of the fallback mark. |
| `src/components/SocialIcon.astro`, `src/components/Reviews.astro` | Inline Facebook/TikTok marks, Google G and external-arrow glyph, plus 15 px star glyphs for reviews. |
| `src/components/Header.astro`, `src/components/Faq.astro`, `src/pages/contact.astro` | Inline decorative menu, close and chevron glyphs, native FAQ chevron, upload and success icons. Buttons and links also use text arrows. |
| `public/fonts/` | Eight local WOFF2 subset files and two license texts, enumerated in the tree. `Base.astro` preloads Barlow 600 and Public Sans 400 Latin. |

All seven `site.photos` entries are null in the inspected source. There are no checked-in customer, worksite or team photographs under `public/`. Current layouts therefore use the illustration and motif fallbacks. Adding a photo requires a valid `{ src, alt, width, height }` descriptor. The code uses native `img` rather than Astro's image processing component. Header and footer currently serve the same full raster, without separate sizes or `srcset`.

## Browser scripts, motion and states

| Source | Existing behavior |
| --- | --- |
| `src/layouts/Base.astro:75` | Creates an `IntersectionObserver` when supported and when reduced motion is off. When a `[data-motif]` intersects, the script adds `is-visible` and stops observing it. |
| `src/components/RoutingMotif.astro:50` | `draw` animates dash offset from 1 to 0 over 1 s with delays of 0.15/0.3 s on later tracks. Tracks remain visible as a static fallback. Only the currently unused `hero` variant has the SMIL signal dot, which starts at 2.2 s and follows the path every 7 s. Reduced motion disables the drawing and hides the dot. |
| `src/components/Header.astro:187` | Desktop click toggles `aria-expanded` and `inert`. Arrow Up/Down opens the list and moves focus to last/first, and cycles through links inside. Escape restores toggle focus. Focus leaving the nav item, outside pointer-down and a change at 1024 px close it. CSS fades/slides the dropdown, rotates the caret and animates nav underlines. |
| `src/components/Header.astro:228` | Mobile menu uses `showModal()`, focuses Close and locks document scrolling with `html:has(...)`. Close button, native Escape, backdrop click and switch to desktop close it. The close event resets `aria-expanded` and returns focus if the trigger is visible. Browser supplies modal focus containment and outside inertness. The drawer enters over 190 ms via opacity and horizontal translation. |
| `src/components/Faq.astro:7` | Native `details/summary` toggles answer content and rotates the arrow 180°. Hover recolors the summary. No JS and multiple questions can be open. |
| `src/components/Reviews.astro:77` | Pause button toggles `aria-pressed`. CSS performs the marquee and responds to hover, focus and reduced motion. Details below. |
| `src/pages/contact.astro:397` | Form enhancement includes dynamic required/hidden fields, dirty-form navigation protection, file list, client validation, fetch, loading state, error status and success focus. Spinner turns every 0.7 s while `aria-busy` is true and is hidden under reduced motion. |
| Other CSS | Home cards lift 3 px and change border color on hover. Company list and footer links add underlines. Review and button variants change fill. Footer social SVGs transition color in 150 ms. Contact inputs and options transition border/fill. Global smooth anchor scrolling and shared 160 ms transitions shorten or turn off for reduced motion. |

The header has two separate menu DOM trees and no `noscript` fallback for either disclosure. Without its script, the desktop service submenu stays inert and the small-screen dialog stays closed. Footer service links and the header quote link still exist. The contact form has its own functional native submission path.

## Contact form and delivery boundary

### Fields and conditional view

The server owns option values in `src/lib/contact.ts:8`. All required marks are local labels, and the required rules for the chosen channel are enforced server-side.

| HTML name / control | Values, constraints and presentation |
| --- | --- |
| `besoin` / radios | Required. Five catalogue slugs plus `je-ne-sais-pas`. Service icon and native radio in each card. |
| `type` / radios | Required. `installation`, `modification`, `depannage`, `autre`. UI calls `installation` “Nouvelle installation”; the shared business label in SMTP/automation is “Installation.” |
| `profil` / select | Optional. Empty, `particulier`, `entreprise`, `syndic`, `telecom`, `autre`. |
| `entreprise` / text | Optional, maxlength 160 and `autocomplete="organization"`. The JS shows and enables it for `entreprise,syndic,telecom,autre` only. Without JS it is visible and optional. |
| `commune` / text | Required, 2–120 characters after trimming and normalization, `autocomplete="address-level2"`. Free-entry town or postal code. |
| `message` / textarea | Required, 10–4000 characters, four rows and 7.5 rem CSS minimum, vertical resize. Help requests project/symptom details and asks visitors to keep access codes confidential. |
| `fichiers` / file | Optional, native multiple input with `accept` and count/size rules from server exports. Repeated parts share this name. Displays name and formatted size in the enhanced view. |
| `nom` / text | Required, 2–120 characters and `autocomplete="name"`. |
| `contactMode` / radios | Required, `email` or `telephone`. On JS init the unselected channel field is hidden, and neither is shown until a choice. The selected input becomes required and the unused value is blanked in the enhanced request. In the native view both inputs remain visible and the server validates only the selected one. |
| `email` / email | Required when selected, maxlength 200, `autocomplete="email"`, spellcheck off. Server format validation. |
| `telephone` / tel | Required when selected, maxlength 40, `autocomplete="tel"`. Server verifies form and 9–15 digits. |
| `_t`, `site_web` | Hidden signed token and visually hidden, non-tabbable honeypot. These are part of the multipart contract. Token is issued on the request with `FORM_SECRET` and is time- and network-bound. |

`/contact?besoin=…&type=…` preselects recognized options. The page generates a new token on each HTML render and sets `Cache-Control: no-store`. Server delivery requires a valid token and applies a process-local throttle. `formData()` is used by both endpoints. Native POST reloads the HTML and preserves text/selections on validation or delivery failure. Selected files must be chosen again there. The JS path preserves the form DOM and its selected files on error.

### Validation, attachment and accessible states

- `novalidate` bypasses browser-native validation bubbles. `localCheck()` checks presence, text minimums and file count/size. On the server, `readEnquiry()` normalizes, trims and truncates inputs, and `validateEnquiry()` checks allowed options and actual email/phone format. Attachment signature validation also runs on the server. The native path validates fields/files in frontmatter before applying anti-spam and calling delivery.
- `FILE_MAX_COUNT = 10` and both per-file and combined limits equal 4 MiB. The picker advertises JPG, PNG, WebP, HEIC/HEIF and PDF. `readAttachments()` drops empty files, validates byte signatures, normalizes content type and sanitizes filename. Server accepts AVIF signatures too, although the picker and help omit AVIF. Client check examines file count and size. The widget is a native picker styled with a dashed border and upload icon, with no custom drag/drop handlers, previews, per-file remove or progress. “Retirer les fichiers” clears all files and refocuses the input.
- Form groups use `fieldset/legend` or `section aria-labelledby`. Inputs use real `label` elements, `required`, autocomplete values and `aria-describedby` to point at help and error text. `showErrors()` populates inline errors and `aria-invalid`, builds a focusable error summary in `#form-status[role=alert]` and focuses it. Its links focus the invalid input or current/first radio. Files have live error and list regions. Success uses `#form-success[role=status]`, and enhanced success removes the form and moves focus to the status panel.
- `setLoading()` disables the submit button, sets `aria-busy`, shows the spinner and changes the label to “Envoi en cours…”. An input event registers a `beforeunload` confirmation, removed after enhanced success. Generic error renders from `#tpl-failure` and may link to `#contact-direct`. There is no local/session storage for drafts or field values.

### HTTP and backend dependencies

The HTML form is `POST /contact` with `enctype="multipart/form-data"` and `data-api="/api/contact"`. The script uses `new FormData(form)` and `fetch`. No JSON envelope is sent by the visitor. `src/pages/api/contact.ts` returns `{ ok: true }` on success, `422 { ok: false, error: 'validation', errors }` with field-keyed French messages, `400` for malformed/rejected requests, `429` throttling, `503` when delivery is unconfigured, and `502` on delivery failure. The JavaScript provides field-specific feedback for `422` and one generic failure treatment for the other cases, including network/non-JSON errors. Native success and failure are rendered directly by `contact.astro` frontmatter.

Both entry points call `src/lib/enquiry-delivery.ts` after their guards. This service makes a UUID and sends via `src/lib/mail.ts` and Nodemailer. When durable automation is enabled it enqueues in Supabase before SMTP, records acceptance and lets a separate worker register the request and files in Sheets/Drive via Apps Script. With the outbox disabled it sends SMTP and can call the validation-only webhook after acceptance. The form's completion copy relates to the HTTP acceptance result. The UI does not await final registration or indicate Google or Supabase job status. There is no browser code or public UI dependency on those services, the worker endpoint or provider credentials.

## Reviews and Google link

`src/config/reviews.ts` exports `reviews: Review[] = []`. The hypothetical data is manually supplied and has `name`, integer `rating` 1–5, `text`, optional `town` and optional display `source`. There is no checked-in review feed, external fetch, moderation interface, aggregation, live rating or place API. The implementation never populates the array automatically. The Google review button is a separate external invitation.

`googleReviewLink()` parses `GOOGLE_REVIEW_URL` server-side and accepts HTTPS with no username, password or nondefault port, and either `g.page/r/<id>/review` with an optional trailing slash or `search.google.com/local/writereview?placeid=<id>`. The regex restricts IDs to word characters and hyphens. This validates URL shape. The configured link still needs to be checked against the business's official profile. Its value was outside this audit. The link uses `target="_blank"`, `rel="noopener noreferrer"`, a Google icon and announced new-tab text.

| Data state | Result on home and contact |
| --- | --- |
| Empty list, no valid link | No review section. This is the empty source list's baseline when the environment supplies no link. |
| Empty list, valid link | Compact invitation band with “Votre avis sur LD CONNECT” and the Google CTA. No cards or pause button. |
| Populated list | “Ce qu’en disent les clients” by default, an animated strip of cards and pause control. The Google CTA is rendered only when the link validates. |

`src/components/Reviews.astro` uses a CSS marquee. It renders two equal groups with a common 1.5 rem gap and a trailing gap to align the seam. Cards are `min(20rem, 78vw)` wide with quote, rating and reviewer details. The linear infinite translation is from `-50%` to zero in the supplied duration, 60 s by default. The second group is `aria-hidden`. Hover pauses, keyboard focus on the viewport or within the track pauses, and the toggle persists for that page via `aria-pressed`. Under reduced motion, the list becomes a horizontal scroll area, hides the clone and hides the pause button. It has no back/next controls, pagination, swipe-driven slide selection or per-review source links.

## Findings for redesign

These findings are based on markup and CSS. Validate the possible effects at representative viewport sizes and with assistive technology during the redesign.

| Priority / area | Evidence and likely consequence |
| --- | --- |
| High · navigation without JS | `Header.astro:27` starts desktop `#menu-expertises` inert and `Header.astro:49` starts a closed dialog. JS is the only way to open either. Keep navigable service links available when scripts fail if replacing the header. |
| High · breadcrumb semantics | `Breadcrumb.astro:8` adds `aria-current="page"` to every item without an href. The service breadcrumb supplies both an unlinked “Expertises” and an unlinked final service, producing two current items. Set the current page on the final item only in a redesign. |
| High · contact recovery | `contact.astro:583` maps all non-422 errors to the same message. Expired tokens have no refresh flow, and retrying the same stale page can repeat the failure. Native malformed `formData()` has no local catch, and native successful POST has no redirect-after-POST. Retaining a valid submission contract matters if improving these states. |
| High · progressive form fields | `contact.astro:419` hides both channels only after script initialization. Company also starts visible. This is functional for native use but can flash/reflow before the enhanced state, and the native UI displays two asterisks on conditional contact inputs. The inline email and phone input states are not normalized until submit. |
| Medium · form scroll length | The one-view form places six 78 px service cards in three rows below 560 px, followed by type, optional profile, locality, descriptions, attachments and contact information. It reserves extensive spacing and a privacy block before the only submit control. Mobile users may need substantial scrolling. Do not remove the native form or its field names when reorganizing it. |
| Medium · horizontal density | `index.astro:181` jumps from one to two to five card columns. Between 620 and 1099 px there is a fifth orphan card. At 1100 px the max gutter yields about 185 px per card before padding. Long titles and French copy may produce taller rows at that transition. No desktop card lock-up or line-clamp exists. |
| Medium · vertical rhythm | Home hero's 13ch headline, minimum 2.7 rem type and near-full-width 660:450 art can make the opening tall on phones. Five service pages stack two hero paragraphs, five situations, five or six scope rows, four preparation items, FAQs and a closing CTA. Standard 44–72 px padding applies per section edge even on otherwise brief Company “Pour qui ?” and “Zone d’intervention” sections. |
| Medium · fixed actions | The mobile header already has an unfiltered quote CTA. Service pages also repeat contextual CTAs in the hero, closing block and fixed bottom bar. `Base.astro:69` reserves a hardcoded 76 px plus safe area, while bar height is content-driven by padding and min button height. At zoom, large text, long labels or two actions, verify that bottom content and focus targets remain clear. |
| Medium · duplicated layout/surface rules | Shared `.page-hero`, `.grid-2` and `.signal-surface` coexist with home-only hero gradients, 404/closing duplicated 7:5 grids and 380 px motifs, service/alarm 5:7 subgrids and near-identical 1 px ruled lists in home, company and services. Footer, nav, form cards and schematics hardcode related blue tones and small corners outside root tokens. The CSS repeats breakpoint values across files, including 1024 px in both header JS and CSS. |
| Medium · typography drift | Homepage H1 changes family, tracking and clamp. Service H1 changes clamp. Home service titles override the shared size entirely. Contact form legends, privacy subheads and header/option text apply further local scales. Current styles allow distinct hierarchies, but retokenizing global headings alone will leave these overrides active. |
| Medium · media and performance | The 439 KB logo source serves both small header and footer instances, with hardcoded height pairs and a negative-margin footer crop alignment. No responsive raster variants. The home art is hardcoded to fibre even though the hero promotes three service areas, and fine SVG labels may become tiny on phones. No real work photos are currently configured. |
| Medium · review controls | Continuous autoplay makes it hard to dwell on a specific off-screen card. The normal track does not expose navigation to a chosen card, and the mask fades edge content. The empty dataset keeps this latent. `reviews-h` and `closing-h` are fixed IDs and safe for current one-instance-per-page use. Reusing either component multiple times requires unique heading IDs. |
| Medium · upload discoverability | “Retirer les fichiers” only clears the complete selection. Limit display emphasizes total size, although client and server also apply the same per-file cap. The UI's AVIF omission conflicts with accepted server bytes. The drag-like container offers the native file picker with no implemented custom drop zone. |
| Low · direct contacts and copy | Contact's wide hero allocates a 2.5:1 grid even when `#contact-direct` is absent. Long configured contact strings use wrapping but can expand the aside. Home repair sets only `besoin`, so “Demander un dépannage” still requires choosing a request type. Privacy notice and privacy page hardcode a contact address independently of `site.legal.privacyContact`. Contact method/location copy and priorities vary among nav, home, footer and contact. |
| Low · tokens, metadata and placeholders | `Footer.astro:8` declares an unused `hasContact`. `.section--tight` has no current template caller. The logo fallback and OG script duplicate a vector mark. The host/consumer mediator are unfinished configuration and legal page placeholders. Photos, public office/map and hours are unset in source, and the review list is empty. The working `site.ts` supplies a SIRET that the committed configuration lacks, although the privacy page reads it. |

For an indication from defined colors, simple sRGB-contrast calculations give about 6.02:1 for white on primary blue, 6.92:1 for navy on cyan, 6.39:1 for muted text on the pale surface and 3.47:1 for the input border against its fill. Footer social-icon hover blue gives about 2.26–2.88:1 against the two gradient endpoints. These are static pairs. Hovered icons are decorative alongside text labels, and this audit did not measure rendered gradients, text, or system states.

## Redesign boundary

| Work area | Safe scope and dependencies |
| --- | --- |
| Visual style | Colors, type, imagery, spacing, cards, accessible focus, gradients and responsive layout can change in `src/styles/global.css` and scoped Astro styles without changing delivery. Global utilities affect every page. Keep safe-area behavior, anchor offsets and visible focus equivalent if rebuilding the shell. |
| Static pages and shared content | Redesign `index.astro`, `entreprise.astro`, service templates, `404.astro`, legal page presentation, `Faq`, `Breadcrumb`, motifs, icons and closing CTA. Keep public routes or handle redirects, preserve service slugs used by enquiry options, and keep appropriate titles, canonical/indexing behavior and metadata. Copy changes to `services` can affect form and automation labels even with stable slugs. |
| Shared chrome | Redesign `Header`, `Footer`, `MobileCta`, `PhoneLinks` and `Logo`. Preserve semantics, route targets, conditional contact actions and focus behavior. Header selectors and matching CSS/JS breakpoint must move together when changed. Footer/other parent `:global` selectors depend on child markup. |
| Reviews | Replace the marquee with an accessible list or carousel while keeping conditional rendering, approved data and external link validation. It has no contact or automation backend dependency. Changing the env setting requires a rebuild for the home page. |
| Contact presentation | Group order, visual hierarchy, layout CSS, text, accessible states and equivalent semantic controls can change in `contact.astro`. Keep `prerender = false`, HTML POST fallback, `no-store` and server-issued token, multipart keys and option values, conditional validation, attachment transfer and the JSON response contract. Preserve or deliberately replace the selector/ARIA wiring when changing component boundaries. |
| Backend boundary | `src/lib/contact.ts` provides shared validation/metadata. `src/pages/api/contact.ts`, `src/lib/enquiry-delivery.ts`, `mail.ts`, `automation.ts`, `automation-outbox.ts`, `src/pages/api/automation-retry.ts` and `automation/` are behind that interface. A presentation redesign does not require changes there. A schema, service slug, attachment-policy or protocol change requires checking SMTP labels, request payloads, outbox and Apps Script contracts. |

Contact browser hooks to preserve together or update together are `#contact-form`, `data-api`, `#form-status`, `#form-success`, `#tpl-failure`, `#submit-btn` and `[data-label]`, `w-email/w-telephone/w-entreprise`, `data-show-for`, `f-<field>`, `e-<field>`, `data-error-for`, and `#f-fichiers-input` / `data-rules` / `#file-list` / `#file-clear`. `#f-fichiers` is the native error anchor and the JS focuses the inner input. Header hooks are `#toggle-expertises`, `#menu-expertises`, `#menu-open`, `#menu-close` and `#mobile-menu`. Use the same semantic tests or revise their locators alongside a redesign.

## Source excerpts

`src/styles/global.css:149` defines the common content width and basic section rhythm.

```css
.wrap { width: 100%; max-width: calc(var(--max) + 2 * var(--gutter)); margin-inline: auto; padding-inline: var(--gutter); }
.section { padding-block: var(--section-space); }
.section--tight { padding-block: var(--s-6); }
```

`src/layouts/Service.astro:25` derives the contextual quote target that is reused by the hero, closing and mobile actions.

```astro
const contactHref = `/contact?besoin=${slug}`;
---
<Base title={metaTitle} description={metaDescription} path={`/${slug}`} mobileCta={contactHref}>
```

`src/components/Header.astro:194` ties the disclosure's visual and accessible state together.

```ts
    const setOpen = (open: boolean) => {
      toggle.setAttribute('aria-expanded', String(open));
      menu.inert = !open;
    };
```

`src/pages/contact.astro:96` declares the native and enhanced submission targets in the same element.

```astro
    {state !== 'sent' && (
      <form class="form" id="contact-form" method="post" action="/contact" enctype="multipart/form-data" novalidate data-api="/api/contact">
        <input type="hidden" name="_t" value={token} />
```

`src/pages/contact.astro:347` shows the checked and keyboard-focus visual treatments on the radio's card.

```css
  .choice:hover { background: #E4F1FA; border-color: var(--c-accent); }
  .choice:has(input:checked) { background: #D9EEF9; border-color: var(--c-accent); box-shadow: inset 0 0 0 1px var(--c-accent); }
  .choice:has(input:focus-visible) { outline: 3px solid var(--c-ink); outline-offset: 2px; }
  .choice input { width: 17px; height: 17px; margin: 0; flex-shrink: 0; accent-color: var(--c-accent); }
  .choice input:focus-visible { outline: none; }
```

`src/components/Reviews.astro:120` implements the direction and movement of the normal review marquee.

```css
  @keyframes marquee {
    from { transform: translate3d(-50%, 0, 0); }
    to   { transform: translate3d(0, 0, 0); }
  }

  .reviews__viewport:hover .reviews__track,
  .reviews__track:focus-within { animation-play-state: paused; }
```

## Complete frontend file tree

The tree includes all `src/` and `public/` files, shared config and front-end tooling. `src/lib/` and the API files are shown because the form uses that server boundary. `automation/` is mapped in `PROJECT_CONTEXT.md`.

```text
ldconnect-site/
├── astro.config.mjs
├── package.json
├── package-lock.json
├── tsconfig.json
├── public/
│   ├── apple-touch-icon.png
│   ├── favicon-32.png
│   ├── icon-512.png
│   ├── logo.png
│   ├── og.png
│   ├── optical-section.svg
│   ├── site-icon.png
│   └── fonts/
│       ├── LICENSE-barlow-condensed.txt
│       ├── LICENSE-public-sans.txt
│       ├── barlow-condensed-latin-600-normal.woff2
│       ├── barlow-condensed-latin-ext-600-normal.woff2
│       ├── public-sans-latin-400-normal.woff2
│       ├── public-sans-latin-500-normal.woff2
│       ├── public-sans-latin-600-normal.woff2
│       ├── public-sans-latin-ext-400-normal.woff2
│       ├── public-sans-latin-ext-500-normal.woff2
│       └── public-sans-latin-ext-600-normal.woff2
├── scripts/
│   ├── assets.mjs
│   ├── checklist.mjs
│   ├── icons-from-logo.mjs
│   ├── test.mjs
│   └── test-automation.mjs
└── src/
    ├── components/
    │   ├── Breadcrumb.astro
    │   ├── ClosingCta.astro
    │   ├── Faq.astro
    │   ├── Footer.astro
    │   ├── Header.astro
    │   ├── Logo.astro
    │   ├── MobileCta.astro
    │   ├── PhoneLinks.astro
    │   ├── Reviews.astro
    │   ├── RoutingMotif.astro
    │   ├── ServiceSymbol.astro
    │   └── SocialIcon.astro
    ├── config/
    │   ├── reviews.ts
    │   ├── services.ts
    │   └── site.ts
    ├── layouts/
    │   ├── Base.astro
    │   └── Service.astro
    ├── lib/
    │   ├── automation-outbox.ts
    │   ├── automation.ts
    │   ├── contact.ts
    │   ├── enquiry-delivery.ts
    │   └── mail.ts
    ├── pages/
    │   ├── 404.astro
    │   ├── alarme-securite.astro
    │   ├── confidentialite.astro
    │   ├── contact.astro
    │   ├── entreprise.astro
    │   ├── fibre-optique.astro
    │   ├── index.astro
    │   ├── maintenance-depannage.astro
    │   ├── mentions-legales.astro
    │   ├── reseaux-cablage.astro
    │   ├── robots.txt.ts
    │   ├── sitemap.xml.ts
    │   ├── videosurveillance.astro
    │   └── api/
    │       ├── automation-retry.ts
    │       └── contact.ts
    └── styles/
        └── global.css
```

## Existing verification to reuse

`scripts/test.mjs` checks crawlable routes, noindex, nav and focus, service CTA preselection, contact validation, attachment delivery, native POST, SMTP failure and review links. It measures overflow and checks the navy background at 320, 390, 768, 1024 and 1440 px and saves screenshots for representative pages at 390, 768 and 1440 px. It exercises the Google link at 390 and 1440 px with a fixture and verifies the no-review baseline. It has no populated review marquee scenario. Run the build before the suite when implementation work begins. This audit used source inspection and asset metadata, with no new screenshots, build, application tests or integration calls.
