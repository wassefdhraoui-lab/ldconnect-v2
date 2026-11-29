# LD CONNECT customer automation

| File | Responsibility |
| --- | --- |
| `Config.js` | Reads and validates Script Properties and defines the French month names, columns, and statuses. |
| `Drive.js` | Opens the root by ID and finds or creates unique child folders. |
| `Sheets.js` | Finds or creates the monthly spreadsheet and initializes its headers and formatting. |
| `Main.js` | Provides `getMonthlyStorage(date)` and returns the root, year, month, spreadsheet, and attachment folder IDs. |
| `Tests.js` | Provides manually runnable Apps Script tests. |
| `Webhook.js` | Authenticates the signed registration and attachment operations. |
| `Customers.js` | Reserves request IDs in a private registry and writes literal customer values to the monthly spreadsheet. |
| `Attachments.js` | Resumes private Drive uploads and confirms the spreadsheet folder link. |

## Apps Script setup

Set these values under **Project Settings → Script Properties**.

| Property | Value |
| --- | --- |
| `ROOT_FOLDER_ID` | ID of the existing Drive folder where the account running the script can create folders and files. Use a development folder for manual tests. |
| `TIMEZONE` | `Europe/Paris`, or another valid IANA time zone. This controls month selection and the timezone of newly initialized spreadsheets. |
| `APP_ENV` | `development` for the development project. The separate production project uses `production`. |
| `APPS_SCRIPT_SHARED_SECRET` | Random secret of at least 32 characters matching the backend value. |
| `ENABLE_CUSTOMER_WRITES` | Unset or `false` by default. Set to `true` only on the development project when ready to test writes. |

The manifest enables the advanced Drive and Sheets services. For a standard Google Cloud project, also enable the Google Drive API and Google Sheets API in that project.

## Execution

Call `getMonthlyStorage(new Date())` from Apps Script, or pass another JavaScript `Date`. The workflow takes a script lock and creates or reuses the year and French-named month folders, the `Clients_YYYY_MM` spreadsheet, and `Pieces_jointes`. It then returns their IDs and releases the lock. A duplicate name for the expected folder or spreadsheet, or a same-named file with a different type, stops execution.

New spreadsheets get a French locale, formatted customer columns, and a status dropdown. A retry can finish an uninitialized single-tab spreadsheet with a blank or compatible partial header and no customer rows. A completion marker prevents subsequent formatting passes after setup.

## Clasp synchronization

Run these commands from `automation/google-apps-script`, using the existing local `.clasp.json` and an authorized Clasp session.

| Command | Purpose |
| --- | --- |
| `clasp status` | Preview files included in uploads. |
| `clasp push` | Upload local scripts and the manifest to the linked Apps Script project when ready to test. |
| `clasp pull` | Download scripts from the linked project. Review local changes first because a pull can overwrite local files. |

The upload list contains the script sources and manifest. Keep Clasp configuration and credentials local.

## Manual tests

1. Synchronize the scripts with the development Apps Script project and confirm its properties point to the development Drive folder.
2. Open the Apps Script editor. Select and run each function below from the toolbar, approving the Google authorization prompt on the first run.
   - `testCurrentMonthCreation`
   - `testRepeatedExecutionWithoutDuplicates`
   - `testDifferentMonthCreation`
   - `testDecemberToJanuaryTransition`
   - `testExistingSpreadsheetReuse`
3. With `ENABLE_CUSTOMER_WRITES=true`, also run `testCustomerRegistration` and `testCustomerAttachmentRecovery`. These two tests use signed fictional fixtures and verify the actual Sheets and Drive changes.
4. Check the execution log for each success message. Open the current month's spreadsheet in Drive and verify the header, filters, formatting, and status dropdown.

The write tests require `APP_ENV=development`. They create or reuse folders for the current month, February 2001, and months in 2098 and 2099 under the configured development root. The spreadsheet reuse test adds a fictional request ID only when it creates its fixture spreadsheet. Test resources remain in Drive for inspection.

## Limitations

- Existing spreadsheets with customer rows, a custom header, or multiple tabs are reused as-is. Review those spreadsheets manually if they need formatting.
- The lock coordinates runs within this Apps Script project. Other projects and manual Drive changes can still introduce duplicates.
- Formatting and validation cover the sheet's existing grid at initialization time.

## Registration and retry architecture

Both contact form entry points use `src/lib/enquiry-delivery.ts` after form, spam and attachment validation. With the outbox enabled, the backend stores the request and its files in Postgres before invoking `src/lib/mail.ts`. SMTP must accept every intended recipient before the request becomes eligible for Google work. The email header `X-Enquiry-Request-Id` carries the original UUID for reconciliation. With the outbox disabled, the form uses the Phase 2 validation-only path and still delivers email if the webhook is unset.

`src/lib/automation-outbox.ts` and `src/pages/api/automation-retry.ts` claim at most one eligible request per invocation with a two-minute lease. The worker never sends SMTP mail. `src/lib/automation.ts` signs each Google request independently using a fresh timestamp. A transient failure backs off from 30 seconds up to 30 minutes, with manual review after eight consecutive failures. A paused webhook is checked again in five minutes. Each worker run can upload one file. A job completes only after the webhook confirms the row, every expected file, and the link when files exist.

The signed JSON envelope carries a `payload` string and its lowercase hex HMAC-SHA256 over exact UTF-8 bytes. Apps Script verifies the five-minute freshness window and allows 30 seconds of forward clock skew. Registration keeps its 64 KiB cap. The attachment operation carries one Base64 file, capped at 4 MiB decoded and about 5.34 MiB with encoding and the envelope. This is an outbound request from Vercel. The original contact form still caps all uploaded files at 4 MiB total.

After the signed POST, the backend accepts at most one Google Content Service redirect. A 302 or 303 must point to HTTPS at `script.googleusercontent.com/macros/echo`. The follow-up GET carries no signed payload or credentials. The backend checks the HTTP status, JSON, operation status, request UUID, and attachment progress before accepting the result. [Google Content Service redirect documentation](https://developers.google.com/apps-script/guides/content#redirects)

The previous webhook client still used a five-second abort signal for the POST, response GET and body. The earlier timeout commit changed logging, and the separate 30-second Supabase RPC setting applies to database calls. A six-second Apps Script execution can finish writing after the worker has aborted, leaving the outbox at `retry-required` with the old `failed` code. The backend now shares a 25-second webhook budget across registration and an optional attachment upload. That reserves some time within the existing 30-second Vercel function limit for database calls.

The backend logs failures under `[Customer automation]` with the request UUID, operation, failure stage, POST status, current HTTP status when available, elapsed milliseconds for the exchange, and error type. The log omits URLs, headers, bodies, exception messages and customer fields. The outbox records `webhook-timeout`, `webhook-transport`, `webhook-redirect`, `webhook-http`, or `invalid-response` for these failures. An Apps Script execution marked completed does not establish that the worker received and verified its acknowledgement.

The private `Customer_Request_Registry` spreadsheet records the UUID, original payload fingerprint, monthly destination and upload progress. A retry uses that destination even if the timezone changes. Keep this registry and monthly request IDs intact. Customer values are written through the Sheets API with `RAW` input. Retries preserve employee fields. Drive reserves an ID for each file before uploading and verifies the stored bytes against the signed manifest. The UUID folder and the link inherit access from the storage root.

After a lost acknowledgement, the worker sends the same UUID and request with a fresh signature. Apps Script verifies the fingerprint and locates the unique row before returning `existing`. The worker continues from the next outstanding attachment or completes after Google confirms all attachment work. This fix only changes the Astro backend. An existing Version 5 deployment serving the current webhook contract can stay in place.

```text
ROOT/
  YYYY/
    MM - French month/
      Clients_YYYY_MM
      Pieces_jointes/
        REQUEST_ID/
          customer-file-1.pdf
          customer-file-2.jpg
```

Upload names have a numeric prefix to distinguish repeated names. Requests without files leave the attachment cell empty and skip the UUID folder.

## Development setup and end-to-end test

Run the mocked suite from the site root with Node 22.18 or newer.

```sh
node --test scripts/test-automation.mjs
```

1. Use a private development Drive root and a separate Supabase project for fictional data. Run [outbox.sql](../outbox.sql) in the Supabase SQL Editor. Keep `ld_private` outside exposed API schemas. The SQL grants the RPC functions to the `service_role` role. Keep the service-role JWT on the server.
2. From `automation/google-apps-script`, run `clasp status` and confirm `Customers.js`, `Attachments.js` and `Webhook.js` are included. Run `clasp push` against the development Apps Script project. Set the Script Properties above.
3. Update the development web app under **Deploy → Manage deployments → Edit → New version → Deploy**. For a first deployment use **Deploy → New deployment → Web app**, **Execute as** yourself, and **Who has access** set to **Anyone**. Copy the `/exec` URL. The HMAC authenticates the server without a Google session. If Workspace disallows anonymous web apps, use a development project that permits this deployment.
4. Set the following backend variables in `.env` or `.env.development.local` for `npm run dev`, or use the Vercel preview environment. Astro loads development settings from the project root for the dev command, and values exported by the shell take precedence. Restart the dev server after env file changes. Use an independent random `CRON_SECRET` of at least 32 characters. Point the existing SMTP settings to a local catcher or dedicated test inbox.

   ```dotenv
   APPS_SCRIPT_WEBHOOK_URL=
   APPS_SCRIPT_SHARED_SECRET=
   CUSTOMER_OUTBOX_ENABLED=true
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=
   CRON_SECRET=
   ```

5. Set `ENABLE_CUSTOMER_WRITES=true` on the development Apps Script project. Run the Apps Script tests above. Then submit a fictional contact enquiry through the website, once without files and once with two small PDFs. Verify the test SMTP inbox received one email per submission. Copy each UUID from `X-Enquiry-Request-Id`.
6. Export `LD_TEST_ORIGIN` (for example `http://localhost:4321`) and `CRON_SECRET` in your shell. Call the retry endpoint until both requests report `completed` when inspected. In PowerShell, use the following. Each GET processes up to one job and one file.

   ```powershell
   $workerUrl = "$env:LD_TEST_ORIGIN/api/automation-retry"
   $workerHeaders = @{ Authorization = "Bearer $env:CRON_SECRET" }
   Invoke-RestMethod -Uri $workerUrl -Headers $workerHeaders
   $requestId = Read-Host 'Fictional request UUID from the test inbox'
   $body = @{ action = 'inspect'; requestId = $requestId } | ConvertTo-Json -Compress
   Invoke-RestMethod -Method Post -Uri $workerUrl -Headers $workerHeaders -ContentType 'application/json' -Body $body
   ```

7. Check that each UUID occurs once in the expected monthly sheet. Open the private folder link from the enquiry with files, check both files, and verify the other row has an empty attachment cell. Call the worker again and confirm it returns `idle`. Stop the SMTP catcher, submit another fictional request, and verify the worker never registers it. Restart the catcher and submit a fresh fictional request. After its email arrives, disable Apps Script writes, call the worker and expect `paused`, reenable writes, and call it again after five minutes. Verify a single email and a completed outbox entry.

## Scheduling and recovery

Once approved for the target environment, add this entry to that deployment’s `vercel.json` and deploy with `CRON_SECRET` set. Vercel sends it as a bearer token. Use a Vercel plan that supports minute-level cron, or an approved scheduler that makes the same authenticated GET. Use the manual calls above for preview testing.

```json
{ "crons": [{ "path": "/api/automation-retry", "schedule": "* * * * *" }] }
```

Use the same authenticated POST as in step 6 for recovery. `{"action":"list"}` lists up to 50 recent review entries. `inspect` shows an individual UUID’s state and reason. After correcting a permanent Google or data configuration error, `{"action":"retry","requestId":"<uuid>"}` requeues an eligible SMTP-confirmed request. A result of `false` means the state did not allow the transition.

If SMTP success could have occurred before the receipt was saved, the job moves to `ambiguous-smtp`. Match the UUID against independent evidence such as the test inbox header or an SMTP delivery receipt covering the intended recipients. Only with evidence, send `{"action":"confirm-smtp","requestId":"<uuid>","confirmed":true,"acceptedAt":"<UTC ISO timestamp>"}` using the observed acceptance time. Keep unresolved entries in review. This workflow never resends the enquiry.

Completed entries clear the duplicate payload and binaries in the same transaction. Keep the remaining UUID and status through the operating retention period, for example 90 days, then have the database administrator purge completed metadata through the database’s retention process. Review unresolved or failed entries regularly before deleting their payloads. Database backups follow the provider’s configured retention. The registry in Drive provides the durable Google-side deduplication record after outbox cleanup.

Before production activation, verify the real migration, worker permissions, end-to-end recovery, and a 4 MiB test file in development. Confirm private Drive access and set up monitoring for endpoint errors, stalled jobs and manual-review entries. The worker processes one job and one file per invocation, so verify that the chosen schedule meets expected volume.
