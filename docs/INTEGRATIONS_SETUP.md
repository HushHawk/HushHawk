# Connecting outside accounts

Every connection below is already built. Each one switches on when its settings are added to the
server's environment (the backend `.env` on EC2) and the backend is restarted. Until then, the
button that needs it is greyed out and its tooltip names the exact settings that are missing.

After adding settings, open **Settings → Integrations → Test All Connections** to check them.

> Never paste keys into chat, email or the code. Put them only in the server's `.env`.

## Before anything: deploy this branch

1. Merge `feat/client-ui` with `main` (main has the County Data API this branch does not have).
2. Run the database migrations: `npm run db:migrate`. This adds:
   - `033_county_signal_triggers.sql`: county-signal automation triggers
   - `034_client_data_fields.sql`: contract signature, inspection date, assignee and buyer offers; the "Waiting On" and "Review" task stages; the company expenses table
3. Run `npm install` (adds `@aws-sdk/client-textract`), then restart the backend.
4. Add `PUBLIC_APP_ORIGIN=https://<the app's domain>` if it is not set yet. Calendar sign-in needs it.
5. Add `INTEGRATION_SECRET=<a long random string>`. It encrypts the calendar sign-in tokens saved in
   the database. (If it is missing, `WEBHOOK_SECRET` is used.) Do not change it later, or the
   calendars will have to be reconnected.

## AI assistant (HawkAI answers, meeting summaries)

| Setting | Value |
|---|---|
| `GEMINI_API_KEY` | From Google AI Studio → Get API key |
| `GEMINI_MODEL` | Optional. Default `gemini-2.5-flash` |
| or `OPENAI_API_KEY` | From platform.openai.com → API keys |
| `OPENAI_MODEL` | Optional. Default `gpt-4o-mini` |

Only one provider is needed. If both are set, Gemini is tried first.

## SMS and calling (Twilio, optional)

Texts already go out through Podio Feeds (`PODIO_FEEDS_APP_ID`, `PODIO_OUTBOUND_PHONE`, `PODIO_OUTBOUND_EMAIL`), and calls go through smrtPhone.
Add Twilio only to send directly from HushHawk. When it is set, HushHawk uses it first and falls back to Podio.

| Setting | Value |
|---|---|
| `TWILIO_ACCOUNT_SID` | Twilio Console → Account Info |
| `TWILIO_AUTH_TOKEN` | Twilio Console → Account Info |
| `TWILIO_PHONE_NUMBER` | The Twilio number to send from, e.g. `+19045551234` |

Before US carriers will deliver business texts, the client must complete **A2P 10DLC registration**
(brand and campaign) in the Twilio Console. Registration takes about 1 to 3 weeks.

## Email sending

Use **one** of these:

| Option | Settings |
|---|---|
| SendGrid | `SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL` (a verified sender or domain) |
| Any SMTP server (Gmail/Workspace, SES SMTP, Outlook) | `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASS`, optional `SMTP_SECURE=true` for port 465 |

Verify the sending domain (SPF and DKIM) so emails do not land in spam.

## E-signature: SignNow (Contracts → Send for Signature)

The client uses SignNow. When `SIGNNOW_API_KEY` is set, SignNow is used even if a Dropbox Sign key is also set.
Contracts already sent through Dropbox Sign keep checking their status with Dropbox Sign.

| Setting | Value |
|---|---|
| `SIGNNOW_API_KEY` | SignNow → API dashboard (app.signnow.com/webapp/api-dashboard) → Apps and Keys → the app → **API Keys** tab. No username or password is needed. |
| `SIGNNOW_SENDER_EMAIL` | Optional. The SignNow account's login email; HushHawk reads it from the account when unset. Invites must come from this address. |

What happens: the PDF is uploaded to SignNow, and each signer gets a SignNow email to sign it (a free-form
invite: they place their signature anywhere, so no fields have to be set up). **Refresh** on the contract shows
who has signed. Once everyone has signed, the signed PDF is saved to the Document Center (Contracts folder).
SignNow signs one document per request, and on a free trial the subject is cut to 100 characters and the
message to 200. A SignNow app starts in development mode; switch it to live in the API dashboard (Go Live).

## E-signature: Dropbox Sign (older option)

| Setting | Value |
|---|---|
| `DROPBOX_SIGN_API_KEY` | Dropbox Sign → Settings → API → API key |
| `DROPBOX_SIGN_TEST_MODE` | Leave unset while testing (requests are marked "test" and are not legally binding). Set to `false` once the client is on a paid API plan. |

What works: choose signers (the seller's email is filled in), attach the PDF or Word file, then send.
The contract shows each signer's status. **Refresh** pulls the latest status from Dropbox Sign.

## Scan & OCR: AWS Textract (Document Center → Scan & OCR)

| Setting | Value |
|---|---|
| `TEXTRACT_ENABLED` | `true` |
| `TEXTRACT_REGION` | Optional. Defaults to `AWS_REGION` |

It uses the same `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` as the S3 vault. In AWS IAM, add the
`textract:DetectDocumentText` permission to that user. It reads PNG, JPEG, TIFF and one-page PDFs up
to 10 MB, shows the text, and lets the user copy it or download it as `.txt`.

## Google Calendar (Calendar → Google Calendar)

1. In Google Cloud Console, create a project and enable the **Google Calendar API**.
2. Set up the OAuth consent screen (Internal if the client uses Google Workspace).
3. Create an **OAuth client ID** of type *Web application*, with this authorized redirect URI:
   `https://<app domain>/api/v1/calendar-sync/google/callback`

| Setting | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | From the OAuth client |
| `GOOGLE_CLIENT_SECRET` | From the OAuth client |

Then an administrator clicks **Google Calendar** on the Calendar page and signs in to the company
calendar. Its events show on the HushHawk calendar, and each HushHawk event gets an
**Add to Google** button. Clicking the button again disconnects the calendar.

## Outlook / Microsoft 365 (Calendar → Outlook)

1. In the Azure portal, go to **App registrations → New registration**.
2. Add this redirect URI (type: Web):
   `https://<app domain>/api/v1/calendar-sync/microsoft/callback`
3. Under API permissions, add the delegated permissions `Calendars.ReadWrite`, `User.Read` and
   `offline_access`.
4. Under Certificates & secrets, create a new client secret.

| Setting | Value |
|---|---|
| `MS_CLIENT_ID` | Application (client) ID |
| `MS_CLIENT_SECRET` | The secret **value** |
| `MS_TENANT_ID` | Optional. The client's tenant ID (default `common`) |

## Zoho Calendar (Calendar → Zoho Calendar)

1. Someone on the client's team signs in at **api-console.zoho.com** with the company Zoho account.
2. Add a client of type **Server-based Applications**:
   - Homepage URL: `https://<app domain>`
   - Authorized redirect URI: `https://<app domain>/api/v1/calendar-sync/zoho/callback`
3. Copy the Client ID and Client Secret.

| Setting | Value |
|---|---|
| `ZOHO_CLIENT_ID` | From the Zoho API Console client |
| `ZOHO_CLIENT_SECRET` | From the Zoho API Console client |
| `ZOHO_CALENDAR_API` | Optional. Leave unset: the calendar address follows the account's Zoho region (zoho.com, zoho.eu, zoho.in...). |

Then an administrator clicks **Zoho Calendar** on the Calendar page and allows access in Zoho (nobody shares
a password). HushHawk asks for `ZohoCalendar.calendar.READ` and `ZohoCalendar.event.ALL`. Events from the
account's default calendar show on the HushHawk calendar, and each HushHawk event gets an **Add to Zoho**
button. Clicking the Zoho Calendar button again disconnects it. Also needs `PUBLIC_APP_ORIGIN` and
`INTEGRATION_SECRET`, like the other calendars.

## Zoom (Video Meetings)

1. In the Zoom App Marketplace, choose **Develop → Build App → Server-to-Server OAuth**.
2. Add the scopes `meeting:write:admin`, `meeting:read:admin`, `recording:read:admin` and
   `user:read:admin`, then activate the app.
3. In Zoom, go to **Settings → Recording**. Turn on **Cloud recording** and **Audio transcript**.

| Setting | Value |
|---|---|
| `ZOOM_ACCOUNT_ID` | From the app's credentials page |
| `ZOOM_CLIENT_ID` | From the app's credentials page |
| `ZOOM_CLIENT_SECRET` | From the app's credentials page |
| `ZOOM_USER` | Optional. The host's Zoom email (default: the app owner) |
| `ZOOM_AUTO_RECORD` | Optional. `false` turns off automatic cloud recording |

What works:
- **Start Meeting Now** and the Zoom tile create a real Zoom meeting.
- **Schedule Meeting** creates the meeting and adds it, with its join link, to the HushHawk calendar.
- Recordings and transcripts from the last 30 days appear under Recordings & Notes.
- **Summarize** turns a transcript into a summary, decisions and action items. It needs the AI key.
- **Create Tasks from Meeting** turns those action items into tasks.
