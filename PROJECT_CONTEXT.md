# LD CONNECT technical handover

## Repository snapshot

This handover describes `C:\work\ldconnect-site` on 29 November 2026. All paths below are relative to that Git repository unless stated otherwise. The branch at inspection was `feature/customer-automation`, based on `34300c9` (`feat: refine LD CONNECT frontend and contact experience`), with 12 local commits ahead of the locally known `origin/feature/customer-automation` (`d08eadd`). Local `main` and `origin/main` pointed to `7fa1dca`. These are local Git observations. Remote deployments and service settings were outside the inspection.

Three tracked files already had local edits. `src/config/site.ts` adds legal and business details, a Nice intervention area and expanded launch checks. `.env.example` adds some automation settings. `src/lib/automation-outbox.ts` raises the Supabase RPC timeout from 5 seconds in `34300c9` to 30 seconds in the working tree. `.agents/` and `skills-lock.json` were untracked. Preserve these changes when beginning further work. The committed privacy page uses `site.legal.siret`, which the committed site configuration lacks and the local edit supplies. An assistant starting from a clean commit should account for this difference.

`C:\work\AGENTS.md` governs development. Work on the current feature branch, stage only related files, review staged changes and make a Conventional Commit after each complete step. Keep validation lightweight. Never push, merge or rewrite history automatically. Keep environment files, credentials, Clasp configuration and real customer records out of Git. Clasp push or deployment requires explicit approval.

## Purpose and business process

LD CONNECT is a Nice-based installation and maintenance business. The French-language public site presents fibre optic work, low-voltage network cabling, video surveillance, alarms and electronic security, and maintenance and troubleshooting. It serves individuals, businesses, property managers and telecom professionals. The main conversion is an enquiry or quote request. The site captures the service, nature of work, location, description, preferred contact details and optional supporting files. LD CONNECT staff assess the request, prepare the quote and arrange the work. Quote amounts, job dates and notes can be maintained in Sheets. There is no customer login, online payment, automatic quote generation or appointment booking in the source tree.

The automation organizes each SMTP-accepted enquiry into a monthly Google Sheet. It stores supporting files in a private Drive request folder when configured. SMTP and the durable automation share a request UUID so staff can reconcile a submission across systems. The visitor sees success after SMTP accepts the message. The registration and file upload run separately through a worker when the outbox is active.

## Stack and folder map

| Area | Implementation |
| --- | --- |
| Frontend | Astro 7.3.3, `.astro` templates, CSS and small browser-side scripts. No client UI framework. |
| JavaScript backend | Node.js ES modules, with application routes and helpers authored in strict TypeScript 6.0.3. Astro compiles these to JavaScript. The lockfile pins Vite 8.3.0 and Nodemailer 10.0.10. |
| Runtime adapters | `@astrojs/node` 11.1.6 in standalone mode locally and `@astrojs/vercel` 11.0.10 when `VERCEL` is set. |
| Automation and data | Google Apps Script JavaScript on V8, Drive API v3, Sheets API v4, Google built-in services, and a private Supabase Postgres outbox reached via PostgREST HTTP RPCs. The backend uses native `fetch` and `node:crypto`. |
| Tooling | npm and `package-lock.json`, `@astrojs/check`, Playwright 1.63.0, `smtp-server` 3.19.13, Node's test runner, and separately authenticated Clasp for Apps Script. The repository does not pin a Clasp version. |
| Assets | Local Barlow Condensed 600 and Public Sans 400/500/600 WOFF2 files plus SIL OFL licenses in `public/fonts/`. Fontsource packages are declared. The site serves the checked-in files through `@font-face` in `src/styles/global.css`. |

The locked Astro package requires Node 22.12 or newer. The automation README calls for Node 22.18 or newer for its mocked suite. The inspection environment reported Node 26.13.1.

```text
astro.config.mjs                 Rendering, adapters and dotenv integration
package.json / package-lock.json Scripts and dependencies
tsconfig.json                    Astro strict TypeScript configuration
src/
  pages/                         Public file-based routes
    api/contact.ts               Enhanced contact form endpoint
    api/automation-retry.ts      Protected worker and operator API
  layouts/                       Base page and shared service template
  components/                    Navigation, footer, CTAs, reviews, symbols and content helpers
  config/                        Company and launch settings, service catalogue, reviews
  lib/                           Validation, SMTP, delivery, webhook and outbox client
  styles/global.css              Layout primitives, design tokens, fonts and accessibility
public/                          Brand logo, icons, Open Graph PNG, optical SVG, fonts
scripts/                         Local test, checklist and asset-generation commands
automation/
  outbox.sql                     Supabase schema, state transitions and role grants
  google-apps-script/            Apps Script code, deployment manifest and runbook
README.md                        Site overview and Google review setup
HANDOVER.md                      Historical delivery and hosting notes from September 2026
```

## Public site and navigation

| Route | Source and behavior |
| --- | --- |
| `/` | `src/pages/index.astro` renders the launch page, links to each service, review section, intervention steps and a maintenance enquiry link. It emits `LocalBusiness` JSON-LD with Nice, country, service summary and configured public contact, site URL and social profiles. |
| `/fibre-optique` | `src/pages/fibre-optique.astro` covers fibre installation, connection, splicing, testing and fault finding. It includes an extra scope note in the shared service layout. |
| `/reseaux-cablage` | `src/pages/reseaux-cablage.astro` covers network outlets, low-voltage cabling and connection setup. |
| `/videosurveillance` | `src/pages/videosurveillance.astro` covers cameras, recording, remote viewing and existing-system troubleshooting. |
| `/alarme-securite` | `src/pages/alarme-securite.astro` covers alarms, intrusion detection and connected door viewers. A slot adds a door-viewer section. |
| `/maintenance-depannage` | `src/pages/maintenance-depannage.astro` covers diagnosis, repairs and restoration of service. |
| `/entreprise` | `src/pages/entreprise.astro` describes the business, audiences, services and intervention area from `site.ts`. |
| `/contact` | `src/pages/contact.astro` renders the form and direct contact links, accepts a native form POST and embeds `Reviews.astro`. |
| `/mentions-legales`, `/confidentialite` | Editor and host disclosures and a French privacy notice for the form and automation. The privacy page describes the use of Vercel, Google and Supabase, access and retention, and data rights. |
| `/404`, `/robots.txt`, `/sitemap.xml` | `404.astro` renders a noindex error page. `robots.txt.ts` allows indexing and disallows `/api/` on an indexable build, and blocks all crawlers otherwise. `sitemap.xml.ts` emits public route URLs on an indexable build and an empty URL set otherwise. |

- `src/config/services.ts` defines the five slugs, short descriptions and display names. The same slugs drive navigation, mobile CTAs, form options and automation labels. `src/layouts/Service.astro` combines hero, situations, scope, preparation, FAQs and a quote link. A service CTA passes `?besoin=<slug>` to `/contact`. The layout can use configured photos and currently falls back to a custom diagram.
- `src/layouts/Base.astro` supplies the French document shell, skip link, header/footer, canonicals, robots metadata, Open Graph tags and the optional mobile quote bar. `src/components/Header.astro` has a sticky desktop menu with keyboard handling and a mobile native dialog. `MobileCta.astro` is used on service pages with the primary phone action when set. `PhoneLinks.astro` supports up to two configured lines, names and display values. `Footer.astro` links expertise, direct contact, legal and configured social profiles.
- `src/config/site.ts` is the main source for brand, legal and contact data, site URL, indexability, audiences, photos and launch checklist. `src/styles/global.css` defines the navy and cyan visual system, fonts and layout primitives. `RoutingMotif.astro` and `ServiceSymbol.astro` render decorative network visuals and service icons. `Faq.astro` uses native disclosure controls. `ClosingCta.astro`, `Breadcrumb.astro`, `Logo.astro` and `SocialIcon.astro` are shared UI.
- `src/config/reviews.ts` has an empty review list. `googleReviewLink()` accepts HTTPS links in the forms `g.page/r/<id>/review` and `search.google.com/local/writereview?placeid=<id>`. `Reviews.astro` renders on home and contact only when the list or validated URL exists. The Google link opens in a new tab. The optional review marquee has pause and reduced-motion behavior. There is no Google review API integration. Facebook, TikTok, Google reviews and the CNIL are external links. The site code has no analytics, embedded maps, browser storage for form values or third-party font requests.

## Contact workflow and HTTP contract

1. `GET /contact` is rendered on demand with `Cache-Control: no-store`. Recognized `besoin` and `type` query parameters preselect the form options. The page issues a server-signed `_t` form token and includes the `site_web` honeypot. The scripts handle conditional fields, file summary and limits, error focus, dirty form navigation prompt and a single in-flight submission. Company is displayed for `entreprise`, `syndic`, `telecom` and `autre` profiles in the enhanced form.
2. The enhanced form sends `multipart/form-data` to `POST /api/contact`. The native form sends the same schema to `POST /contact` and gets rendered HTML. The enhanced path blanks the unused contact channel. `prepareCustomerRequest()` does the same for automation on either path. Native error responses restore text values and ask the visitor to reselect files.
3. `src/lib/contact.ts` owns `readEnquiry()`, `validateEnquiry()`, option lists, `labelFor()`, attachment limits and the spam logic. The field keys are `besoin`, `type`, `profil`, `commune`, `message`, `nom`, `contactMode`, `email`, `telephone`, `entreprise` and repeated `fichiers`. A service or `je-ne-sais-pas`, a type (`installation`, `modification`, `depannage`, `autre`), locality, a description of at least 10 characters and a name are required. The preferred channel is `email` or `telephone` and only that channel must validate. Profile and company are optional. Normalization trims and caps field lengths, including the 4,000-character message. Phone validation accepts separators and requires 9–15 digits.
4. `issueToken()` and `verifyToken()` use HMAC-SHA256 with `FORM_SECRET`, a timestamp and an IP network scope derived by `clientIp()` from the first forwarded IP or Astro's address. The token must be older than 2.5 seconds and younger than 6 hours. The scope is intended to represent an IPv4 /24 or IPv6 /64. `throttled()` permits five validated delivery attempts per address per 15 minutes within a server process. `scoreSpam()` flags scores of four or higher and preserves delivery. Scores can add `[SPAM?]` to the SMTP subject and send details in the message, including `X-Enquiry-Spam-Score` when scored.
5. `readAttachments()` accepts up to ten nonempty files with a 4 MiB per-file and aggregate limit. The browser checks count and size. The server examines file signatures, derives the MIME type and sanitizes and prefixes the filename. Supported signatures are JPEG, PNG, WebP, HEIC/HEIF brands mapped to HEIC, AVIF and PDF. Identical limits apply to both form routes.
6. `src/lib/enquiry-delivery.ts` centralizes delivery in `deliverEnquiry()`. It generates a UUID on every accepted delivery attempt and passes it to `sendEnquiry()` in `src/lib/mail.ts` as `X-Enquiry-Request-Id`. Mail includes the service and type display labels, selected contact, customer message, metadata and attached files. The IP is sent in `X-Enquiry-Origin`. Email-mode requests get a `Reply-To`. Nodemailer must report acceptance of every intended envelope recipient. This acknowledgement refers to SMTP acceptance. Routing to the final inbox can occur later.

| API result | Meaning |
| --- | --- |
| `200 { ok: true }` | SMTP accepted the intended recipients and the delivery handler returned. |
| `400` with `invalid` or `rejected` | Form parsing failed, honeypot was filled, or the token failed verification. |
| `422` with `validation` and `errors` | French field-keyed validation errors, including `fichiers` when applicable. |
| `429` with `throttled` | The process-local attempt limit was reached. |
| `503` with `delivery` | Minimum SMTP configuration is missing. |
| `502` with `delivery` | The delivery handler threw, including enqueue/configuration failure in durable mode or failed/unconfirmed SMTP. |
| `GET /api/contact` returns `405` | The endpoint accepts form POSTs. |

Native `POST /contact` renders success, validation or failure instead of the JSON contract. Its frontmatter validates fields and reads attachments before checking the honeypot, token and throttle. The JSON route checks the honeypot and token first. Both share the same SMTP and automation functions. Astro's request-origin checks also apply to form submissions through the framework defaults.

## Delivery modes and service boundaries

| Mode | Sequence and visitor outcome |
| --- | --- |
| Outbox disabled | Browser → Astro → SMTP → optional signed validation-only Apps Script call. The validation call runs inline after acceptance and is best-effort. Missing webhook configuration or failed validation still leaves the SMTP success intact. This path sends attachment metadata to validation and the actual files to SMTP. It does not write to Sheets or Drive. |
| Outbox enabled | Browser → Astro → Supabase enqueue of normalized request, attachment hashes and Base64 files → SMTP → record SMTP outcome in Supabase. Enqueue and valid webhook settings are prerequisites for sending in this mode. After SMTP acceptance the visitor sees success even if persisting the receipt fails. A separate authenticated worker claims confirmed jobs from Supabase and talks to Apps Script. |

`prepareCustomerRequest()` and `createCustomerRequest()` in `src/lib/automation.ts` define the v1 payload. Fields are `schemaVersion`, UUID `requestId`, UTC ISO `submissionDate` and `emailAcceptedAt`, the normalized `customer`, optional French `labels`, `spam` containing score and suspicious flag, and `attachments` with filename, type, byte length and, on the write path, SHA-256. The outbox inserts `emailAcceptedAt` on claim using the recorded acceptance. It does not persist the visitor IP or user-agent as part of this payload.

## Supabase outbox and operator workflow

`automation/outbox.sql` defines `ld_private.customer_outbox` keyed by UUID. It stores `payload` and `files` as JSONB, SMTP acceptance/reconciliation timestamps, state, scheduling timestamps, a lease UUID, failure count and a short diagnostic code. RLS is enabled, the private schema should stay outside exposed API schemas, and public RPCs use `SECURITY DEFINER`, an empty `search_path` and service-role-only execution. There is no Supabase SDK or direct browser access. `src/lib/automation-outbox.ts` posts JSON to `/rest/v1/rpc/ld_automation_<command>` with API key and bearer headers and blocks redirects.

| RPC suffix | Responsibility |
| --- | --- |
| `enqueue` | Insert `pending-smtp` with a two-minute due time, validating manifest/file count and rejecting duplicate UUIDs via the primary key. `queueCustomerRequest()` computes SHA-256 and Base64 before this call. |
| `smtp` | Record `smtp-accepted`, definite `manual-review` with `smtp-rejected`, or `ambiguous-smtp` with `smtp-unconfirmed`. Acceptance must have a timestamp between submission and the database clock plus 30 seconds. Only an unprocessed `pending-smtp` row can transition. |
| `claim` | Reap up to 10 expired SMTP or worker holds, then claim at most one due, SMTP-confirmed job using `FOR UPDATE SKIP LOCKED`. Eligible states are `smtp-accepted`, `automation-pending` and `retry-required`. The claim issues a two-minute `automation-processing` lease. An expired pending SMTP row becomes ambiguous. An expired worker lease counts as a failure. |
| `file` | Return one Base64 file by zero-based index only for an active lease on an SMTP-confirmed job. |
| `finish` | Finish under the matching active lease. `pending` immediately schedules the next file and resets failures. `paused` retries after five minutes. Transient `retry` uses exponential backoff from 30 seconds up to 30 minutes, with review on the eighth consecutive failure. `review` pauses for operator action. `completed` clears payload and files in the same transaction and retains status metadata. |
| `review` | List up to 50 recent ambiguous and manual-review jobs, inspect one UUID's status and timestamps, requeue an eligible SMTP-confirmed row, or reconcile a previously ambiguous acceptance. |

`src/pages/api/automation-retry.ts` is an on-demand endpoint. Both methods require `Authorization: Bearer <CRON_SECRET>` and active `CUSTOMER_OUTBOX_ENABLED`. Missing/wrong auth returns `401`, and disabled or unavailable dependencies return `503`. `GET` processes up to one request and one outstanding file. A successful response uses `{ ok: true, status }` with `idle`, `pending`, `completed`, `paused`, `retry` or `review`. `POST` takes JSON up to 2,048 characters and returns `{ ok: true, result }` for valid operations or `400` for malformed input. Actions are `list`, `inspect`, `retry`, and `confirm-smtp`. Use the original UUID with all actions except `list`. `confirm-smtp` requires `confirmed: true` and a canonical UTC ISO `acceptedAt` supported by independent SMTP or inbox evidence. A false SQL result means the transition did not occur. `inspect` is metadata only.

The worker never resends SMTP. A Nodemailer rejection or `EENVELOPE` prevents Google writes, while an ambiguous outcome requires independent evidence before progressing. Reconciliation uses `X-Enquiry-Request-Id`, and the Apps Script registry uses that same UUID. Repeated browser submissions can generate new UUIDs. The UUID protects retries for one original submission rather than deduplicating separate form submissions.

## Apps Script protocol and Google data model

`src/lib/automation.ts` sends `{ payload, signature }`, where `payload` is a JSON string and `signature` is lowercase hex HMAC-SHA256 over the exact UTF-8 string. Every exchange adds a fresh UTC `issuedAt`. The configured endpoint must be a credential-free HTTPS `script.google.com/macros/s/<deployment>/exec` URL without a query or fragment. The client allows one 302/303 redirect to HTTPS `script.googleusercontent.com/macros/echo` with a credential-free GET. It verifies JSON structure, success status for the operation, matching UUID and valid attachment progress. The webhook budget is 25 seconds across registration and any subsequent attachment upload in a single worker run.

`automation/google-apps-script/Webhook.js` is the entry point (`doPost()`, `validateWebhook_()`, `validWebhookRequest_()`). It verifies content type, size, HMAC, schema, UUID, timestamps and field shape. Signed messages must be within five minutes and may be up to 30 seconds ahead of the script clock. A validation or registration envelope is capped at 64 KiB. An attachment operation carries one Base64 file, up to 4 MiB decoded plus Base64/envelope overhead. The webhook uses a script lock with a one-second acquisition attempt. Development permits validation. Production requires `ENABLE_CUSTOMER_WRITES=true` even for the endpoint to be enabled. The write gate also applies to explicit `register` and `attachment` operations.

| Operation | Contract and side effects |
| --- | --- |
| Validation only | `validationOnly: true` with the full request. `validated` echoes the UUID. A 10-minute Apps Script cache detects conflicting reuse of a UUID in validation mode. Drive and Sheets remain untouched by this call. |
| Registration | `action: 'register'` with the full request, including attachment hashes. `registered` or `existing` echoes the UUID and either confirms completion or returns the zero-based `nextAttachment`. |
| File upload | `action: 'attachment'` with schema version, UUID, index and Base64 content. `attachment-saved` echoes the UUID and progress or completion. The worker fetches one file from Supabase after registration tells it which one is outstanding. |
| Error | Google application errors use `{ ok: false, error }`. `advanceCustomerAutomation()` maps disabled cases to pauses, known permanent contract/storage conflicts to review and transient errors to retry. Transport, timeout, redirect, HTTP and acknowledgement failures have separate codes. |

```text
Configured private Drive root/
  Customer_Request_Registry        Google spreadsheet for UUID reservations
  YYYY/
    MM - French month/
      Clients_YYYY_MM               Monthly enquiry spreadsheet
      Pieces_jointes/
        REQUEST_ID/                 Created when the request has files
          numbered-attachment.pdf
```

| Script file | Important responsibilities |
| --- | --- |
| `Config.js` | `getAutomationConfig_()` validates Script Properties and constructs the time-zone-aware month formatter. Defines the French column names and status values. |
| `Main.js` | `getMonthlyStorage(date)` obtains the script lock, then `getMonthlyStorageLocked_()` creates or reuses the year/month hierarchy using the submission date and configured `TIMEZONE`. Returns root, year, month, spreadsheet and attachment folder IDs. |
| `Drive.js` | `getRootFolder_()` opens the configured root. `findUniqueChildFolder_()` and `getOrCreateChildFolder_()` enforce unique child folder names and ignore trashed entries. |
| `Sheets.js` | Finds or creates a spreadsheet directly under the month folder using the advanced Drive service. `initializeCustomerSpreadsheet_()` applies French locale, time zone, headers, row banding, filter, widths and data validation to blank or compatible single-tab spreadsheets. The completion marker is `LD_CONNECT_CUSTOMER_SHEET_V1`. `formatCustomerRows_()` also supports newly added rows. |
| `Customers.js` | `registerCustomerLocked_()` reserves the UUID and canonical SHA-256 fingerprint in `Customer_Request_Registry`, along with the original destination and upload state, before writing the customer row. `findCustomerRow_()` demands a unique UUID. Repeat registration reuses the destination and locates the existing row, even after a time zone change. `Sheets.Spreadsheets.Values.update()` with `RAW` stores customer text literally. |
| `Attachments.js` | `attachCustomerFileLocked_()` validates order, size, file signature and SHA-256. It reserves a Drive file ID in the registry before creation, then verifies stored metadata and checksum so a lost response can be recovered. `attachmentProgress_()` writes and verifies the rich-text folder link in column L after all files are present. Folder access follows the storage permissions. |
| `Tests.js`, `Code.js` | `Tests.js` contains editor-run tests for month boundaries, reuse, idempotent registration and attachment recovery. `Code.js` contains a legacy `createTestFolder()` smoke helper that creates a Drive folder and logs its IDs/URL. It is outside the enquiry flow. Keep tests in development storage. |

The monthly sheet has 16 columns. A–M cover request ID, receipt time, name, phone, email, company, profile, locality, service, request type, description, attachments and status. N–P are quote value, intervention date and staff notes. New rows start as `Nouveau`. The dropdown also includes `Contacté`, `En attente`, `Devis envoyé`, `Accepté`, `Refusé`, `Intervention planifiée`, `Terminé` and `Annulé`. Retry preserves staff edits. Requests with no files leave the link cell empty. The registry stores the UUID, fingerprint, destination spreadsheet ID, attachment parent ID, a row-saved marker, and upload manifest/IDs/progress. The registry is the Google-side deduplication record after Supabase removes the temporary copy.

## Configuration and secret handling

`astro.config.mjs` loads Vite dotenv values in `development` mode for `astro dev` and `production` mode otherwise. Existing shell or host values win. The integration copies values into `process.env` for SSR and assigns Astro's `site` from `SITE_URL` if present. `npm run preview` separately loads `.env` with Node for the standalone server. Set public values during build for prerendered routes and supply matching runtime values for SSR. Rebuild when changing public settings for static pages.

| Website variable | Purpose |
| --- | --- |
| `SITE_URL`, `DEPLOY_ENV` | Canonical site origin and indexing gate. Only `DEPLOY_ENV=production` and a nonempty `SITE_URL` make `site.indexable` true. Use a valid absolute site origin. The flag is independent of the provider's production/preview label. |
| `PUBLIC_PHONE`, `PUBLIC_PHONE_DISPLAY`, `PUBLIC_PHONE_NAME`, `PUBLIC_PHONE_2`, `PUBLIC_PHONE_2_DISPLAY`, `PUBLIC_PHONE_2_NAME`, `PUBLIC_EMAIL` | Public contact configuration. The first populated phone line becomes primary. These are intended for published output. |
| `GOOGLE_REVIEW_URL` | Optional verified Google Business Profile review request link. Managed separately from the review list. |
| `CONTACT_TO`, `SMTP_HOST`, `MAIL_FROM` | Minimum runtime settings for `isConfigured()` in `mail.ts`. Destination, SMTP server and sender identity. The launch checklist also requires port and auth settings for the planned setup. |
| `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Transport options. Port defaults to 587. `SMTP_SECURE=true` selects implicit TLS. SMTP authentication is provided when `SMTP_USER` is set. |
| `FORM_SECRET` | Private token key. The launch checklist requires at least 32 characters. The runtime issues no token when absent and submissions cannot pass token validation. |
| `APPS_SCRIPT_WEBHOOK_URL`, `APPS_SCRIPT_SHARED_SECRET` | Server-side `/exec` destination and matched HMAC key. The key must have at least 32 characters. Both can be omitted for SMTP-only delivery with the outbox off. |
| `CUSTOMER_OUTBOX_ENABLED` | Set to `true` to activate durable enqueue and the worker. Any other value selects the optional inline validation-only mode. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase origin and server-only key. The client accepts an HTTPS `*.supabase.co` project origin with an optional trailing slash. Use the service-role credential expected by the RPC grants. |
| `CRON_SECRET` | Independent private bearer token of at least 32 characters for the worker and operator endpoint. |
| `VERCEL`, `HOST`, `PORT` | Build adapter selector and standalone server bind options. The configuration uses `output: 'static'`, no trailing slash, file-format pages, HTML compression and an on-demand Vercel function limit configured at 30 seconds. |
| `LDCONNECT_TEST_PORT`, `LDCONNECT_TEST_SMTP_PORT`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | Local browser test ports (defaults 4321 and 2525) and optional Chromium executable path. `LD_TEST_ORIGIN` is a shell helper used in the automation runbook. |

| Apps Script property | Purpose |
| --- | --- |
| `ROOT_FOLDER_ID` | Existing private Drive folder that the executing account can write to. Use distinct development and production roots. |
| `TIMEZONE` | IANA time zone for picking the month and formatting dates, with `Europe/Paris` as the documented example. `appsscript.json` sets the script project time zone to `Europe/Berlin`. The storage code explicitly uses the property. |
| `APP_ENV` | `development` or `production` for webhook mode. Editor registration and attachment tests require development. |
| `APPS_SCRIPT_SHARED_SECRET` | The same random HMAC secret configured on the Astro server. |
| `ENABLE_CUSTOMER_WRITES` | String `true` enables registration and uploads. Keep it off until the target environment is ready. |

The working `.env.example` lists the core site, contact and SMTP names plus the webhook URL/key, Supabase URL and outbox flag. It omits `GOOGLE_REVIEW_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET`. The automation README and configuration table above cover the missing keys. Keep SMTP credentials, shared and form secrets, service-role key, cron secret and `.clasp.json` out of Git and browser assets. Do not put real enquiries, provider credentials or private resource identifiers in examples or operational logs.

## Build, hosting and deployment

1. Install locked dependencies with `npm ci` at the site root. Use `npm run dev` for local development or `npm run build` followed by `npm run preview` for the local standalone production output at `dist/server/entry.mjs`. Astro prerenders public content and technical routes. `/contact`, `/api/contact` and `/api/automation-retry` declare `prerender = false`.
2. `HANDOVER.md` records Vercel as the planned host with a GitHub integration, `main` as production and other branches as previews. This describes the intended setup. The current Vercel project, domain, billing plan, environment variables and Git integration were not confirmed. Set production indexing variables only where intended, and keep test SMTP, Supabase and Apps Script separate from production.
3. Apply `automation/outbox.sql` in the target Supabase SQL editor when setting up the outbox. Keep API exposure and access restricted as described above. The repository has no automated migration runner.
4. In the target Apps Script project, enable the advanced services declared in `appsscript.json`. A standard Cloud project also needs the corresponding APIs enabled, per the automation README. `.claspignore` limits sync to script sources and the manifest. The documented web app runs as its owner with access set to Anyone so the backend can call `/exec` without a Google browser session. The signed envelope authenticates requests. Create a new deployment version when publishing approved script changes. Check the local Clasp target first and obtain approval before a push or deploy. The acknowledgement fix in `1858fd2` changed the backend and kept the existing v1 script contract.
5. Schedule authenticated `GET /api/automation-retry` after the migration, script properties, webhook and SMTP are configured. `automation/google-apps-script/README.md` proposes a once-per-minute `vercel.json` cron entry or an approved scheduler with the same bearer header. There is no tracked `vercel.json`, cron definition or GitHub Actions workflow. Manual worker calls can exercise preview instances. An externally configured schedule remains possible and was not verified.

## Tests and operations

| Command or procedure | Coverage and constraints |
| --- | --- |
| `npm run check` | Astro/TypeScript type and diagnostic checks. |
| `npm run build` then `npm test` | `scripts/test.mjs` launches the built Node server, a local SMTP catcher and Chromium. It checks routes, links, indexing, desktop/mobile navigation and layout, review links, contact validation, attachments, SMTP/UI success and failure, native fallback and anti-spam. The test server turns off durable automation. It expects a nonindexable test build without a review link in the baseline. The browser must be installed for Playwright or supplied via its executable path setting. Screenshots go to `.test-output/`. |
| `node --test scripts/test-automation.mjs` | Separate mocked suite with real Node route/helpers and Apps Script source against fake Google, SMTP and Supabase implementations. Guards webhook validation, redirects and acknowledgements, SMTP receipt gating, idempotency, concurrent/recoverable writes and partial uploads, retry and reconciliation. It is outside `npm test` and does not run live SQL or Google services. |
| Apps Script editor tests | `testCurrentMonthCreation`, `testRepeatedExecutionWithoutDuplicates`, `testDifferentMonthCreation`, `testDecemberToJanuaryTransition`, `testExistingSpreadsheetReuse`, `testCustomerRegistration` and `testCustomerAttachmentRecovery`. Use a separate private development root and fictional records. These tests create actual fixture resources which remain for inspection. |
| `npm run checklist` | `scripts/checklist.mjs` reports `launchRequirements` and optional content from `site.ts`. Missing requirements produce a nonzero exit. The checklist evaluates configuration and values. It does not verify provider connectivity or outbox health. |
| `npm run assets` | `scripts/assets.mjs` and `scripts/icons-from-logo.mjs` use Chromium to generate `public/og.png` and favicons from the brand assets. |

For a delivery incident, correlate the mailbox header, outbox `inspect` response and `[Customer automation]` logs by UUID. The webhook logs operation, failure stage, HTTP/post status, elapsed time and error type. They omit the URL, body, headers and customer fields. A completed Google execution can coexist with a lost acknowledgement. After a correctable error, recover the original UUID through the outbox so Apps Script returns `existing` or resumes the outstanding file. Use the detailed development, scheduler, recovery and retention procedures in `automation/google-apps-script/README.md`.

For a live development check, the runbook calls for a fictional request without files and another with two small PDFs, verification of one SMTP message and one row per UUID, a private folder-link check, and then retry/paused behavior. It also calls for a 4 MiB development file and live migration validation before production activation. This handover was based on source and Git inspection. Application tests, provider connectivity, database migrations, deployment, and real Google Apps Script/Drive/Sheets behavior were not exercised in this task. The historical `HANDOVER.md` records earlier local and Gmail delivery tests for the pre-outbox site.

## Current limitations and outstanding work

| Area | Source evidence and outstanding work |
| --- | --- |
| Production launch data | `src/config/site.ts` still sets `legal.host` and `legal.mediator` to `null`. `mentions-legales.astro` renders placeholders and an incomplete notice with the current host value. The working tree marks legal name and SIREN as verified and supplies additional company details. The publication director and intervention area still have confirmation comments. Verify public contact, intended domain/build flags, company approval of coverage and legal/privacy copy with the operator. Photos, hours, and visitor address/map are unset in source. |
| Configuration and deployment | Check the actual Vercel environment, production domain, cron/scheduler, Supabase migration and grants, deployment version and Apps Script configuration. Without a worker invocation, accepted jobs stay in the queue. `GOOGLE_REVIEW_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` still need coverage in the dotenv example. |
| Timeout interaction | The working-tree Supabase RPC timeout is 30 seconds per call. The worker can perform claim, file and finish calls around a 25-second Google budget, all inside a Vercel function configured for 30 seconds. These independent deadlines can overrun the function under latency, and the same RPC timeout affects form enqueue and SMTP receipt saves. A lease can recover an interrupted worker later. The 30-second RPC setting is a local edit, even though the automation README already describes it. |
| Acknowledgement uncertainty | If SMTP accepts but `recordSmtpOutcome()` fails, the contact can report success and the outbox row may become `ambiguous-smtp`. This is intentional recovery behavior. If the browser loses the response or a native POST is resubmitted, a new attempt can have a different UUID and produce another email. The code has no cross-submission idempotency key. |
| Throughput and retained data | One worker call claims one job and uploads at most one file. Apps Script serializes writes with its project lock. The source has no job backlog monitoring or automatic cleanup of completed metadata, ambiguous/failed records, Sheets, Drive or SMTP data. Privacy copy states a 90-day period for completed metadata, subject to deduplication needs. SQL clears the temporary payload and files on completion. Operators need a retention process for metadata, unresolved payloads and backups. |
| Drive/Sheets integrity | Existing custom, multi-tab or populated sheets can be left untouched by initialization. Registration requires a single tab with exact expected headers. Manual renames, duplicate entries, deleted rows or altered links can interrupt retries. The script lock coordinates only one Apps Script project. Keep the registry, UUIDs and destination permissions intact. |
| Form spam and token UX | Limits are process-local across serverless instances and reset on cold starts. Tokens are scoped by the proxy address and expire on long-lived pages. The user sees a generic failure for token/throttle errors. There is no token refresh flow. A malformed native form POST has no explicit `formData()` error handler, unlike `/api/contact`. |
| Small UI and data discrepancies | Frontend file picker/help omits AVIF even though both server sniffers accept it. Home's maintenance CTA passes `besoin` only, while the browser test sets both preselection parameters directly. Privacy email is hardcoded in `confidentialite.astro` and the contact notice, while the working `site.legal.privacyContact` comes from `PUBLIC_EMAIL` for the checklist. The postal rights address is also hardcoded in the privacy page. These paths can drift when configuration changes. |
| Verification | The clean-commit `siret` mismatch and the code-level discrepancies above were found by inspection. Confirm their runtime impact and exercise the real mail, outbox, scheduling, recovery and private access paths in development before relying on them in production. |

## Important decisions and history

| Commit | Change and context |
| --- | --- |
| `aa58e31`, `7fa1dca` | Initial marketing site, form and branding, then the Vercel hosting decision. The original `HANDOVER.md` captures this stage. |
| `0071129`, `974da3d` | Network-bound anti-spam controls and higher attachment count while keeping the aggregate limit. |
| `c7e2efb` → `1c4deaf` | Clasp/Apps Script integration, private local Clasp config and reusable monthly Drive/Sheets storage. |
| `e867bf3`, `001f4ab`, `871fbc2`, `d08eadd` | Signed validation-only webhook after SMTP acceptance, integration tests and initial deployment notes. The compatibility path remains when the outbox is off. |
| `aefe828`, `c5f6945`, `be6da73` | UUID registry and idempotent rows, private resumable attachments, then a durable Supabase outbox and protected worker. SMTP remains the acceptance gate. |
| `6ffb995`, `494fca6`, `6ce27ee` | Added recovery/attachment coverage, documented deployment and fixed the request-conflict test fixture. |
| `ff6808f`, `1858fd2` | Added diagnostics and later strict redirect/progress validation, a shared 25-second webhook budget, recovery of lost acknowledgements and dotenv integration. Current backend timeout behavior should be read from source. |
| `6991369`, `93436b3`, `ce4b279`, `34300c9` | French privacy copy and notice, telecom visual redesign, opt-in Google review link, and updated navigation, contact experience, styles and browser coverage. |

Use current source for behavior and `automation/google-apps-script/README.md` for live setup and recovery. `HANDOVER.md` predates durable automation and recent frontend/legal changes. It describes SMTP-only attachment handling, older launch data and older privacy copy. `README.md` remains the compact site setup reference.
