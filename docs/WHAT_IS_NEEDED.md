# HushHawk: what is left before every feature is live

All the code is built. What is left is deploying it and adding the client's account keys.
For step-by-step key setup, see **[INTEGRATIONS_SETUP.md](INTEGRATIONS_SETUP.md)**.

## A. Deploy the server (developer, no client action)

Until this branch is deployed, the live server does not have the new endpoints. The pages show
"needs the latest server update" wherever that matters.

1. Merge `feat/client-ui` with `main`, because `main` holds the County Data API.
2. Run `npm install`. This adds `@aws-sdk/client-textract`.
3. Run `npm run db:migrate`. This applies:
   - `033_county_signal_triggers.sql`: county-signal automation triggers
   - `034_client_data_fields.sql`: contract signature, inspection date and assignee; buyer offers; the Waiting On and Review task stages; company expenses
4. Set `PUBLIC_APP_ORIGIN` and `INTEGRATION_SECRET` in the backend `.env`, then restart the backend.

What this deploy turns on (no outside account needed):

| Feature | Page |
|---|---|
| Bulk Assign, Avg. Time to Complete, Waiting On and Review stages | Tasks |
| County-signal automation triggers (Foreclosure, Code, Tax, Probate, Vacant, Expired) | Automations |
| Buyer offers per deal (record, rank, accept, counter, decline) | Dispositions |
| Inspection deadline and assigned-to per contract | Contracts |
| Company expenses, EBITDA and margin (also in the CSV export) | Analytics |
| Annual goal shared with the whole team | Analytics, Settings |
| Repeating calendar events (daily, weekly, every 2 weeks, monthly) | Calendar |
| Last backup, stored copies, Back Up Now | Settings → Storage & Backups |
| Edit a contact (name, company, category, phone, email, tags, notes) | Contacts |
| Auto-pause a workflow when 5% or more of its last 20 runs fail (admin switch, off by default) | Automations |
| 30-day run totals, Needs Review count, Bulk Run of manual workflows | Automations |
| Relatives / Associates from skip-trace data, when the provider returns them | Properties |
| Owner Inactivity trigger: open seller leads with no call, text or email for N days (default 30, set by an admin on Automations; checked every 6 hours, fires once per quiet stretch). Migration `035_owner_inactivity_trigger.sql` | Automations |
| Assign, Snooze and Mark Complete shared with the whole team, with who-did-what in the activity log (anything saved in a browser before moves to the server on the next visit) | Communications |

## B. Accounts the client must sign up for (the code is ready)

Add the keys in the backend `.env`, restart, then run **Settings → Test All Connections**.

| Account | Turns on | Server settings |
|---|---|---|
| AI key (Google Gemini or OpenAI) | Full HawkAI answers, meeting summaries and action items, Communications → HawkAI Suggested Reply and sentiment | `GEMINI_API_KEY` or `OPENAI_API_KEY` |
| Dropbox Sign | Contracts → Send for Signature, signer status | `DROPBOX_SIGN_API_KEY` |
| AWS Textract (the existing AWS account) | Document Center → Scan & OCR | `TEXTRACT_ENABLED=true`, plus the IAM permission |
| Google Cloud OAuth app | Calendar → Google Calendar two-way sync | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Azure app registration | Calendar → Outlook two-way sync | `MS_CLIENT_ID`, `MS_CLIENT_SECRET` |
| Google Search Console and Business Profile | Digital Intelligence → HawkRank SEO health, rankings and keywords | not built yet; needs the account first |
| An ad-intelligence data source | Digital Intelligence → Competitor Intelligence | not built yet; needs the client to pick a provider |
| Email event webhook (SendGrid) | Cash Buyers → Delivery Tracking opens and clicks | not built yet; needs SendGrid first |
| Zoom Server-to-Server app | Video Meetings: start and schedule Zoom meetings, recordings, transcripts | `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` |

### Optional: direct text and email carriers

Texts and emails already go out through **Podio Feeds**. HushHawk creates an outbound Feeds item and the Podio workspace's automation delivers it. Calls go through smrtPhone. The carriers below are needed only to send directly from HushHawk instead, which is faster and reports delivery. HushHawk tries them first and falls back to Podio.

| Account | Turns on | Server settings |
|---|---|---|
| Twilio, plus A2P 10DLC registration | Direct texts and calls | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` |
| SendGrid or an SMTP mailbox, with a verified domain | Direct email | `SENDGRID_API_KEY` and `SENDGRID_FROM_EMAIL`, or `SMTP_*` |

## C. Still needs a decision from the client

| Feature | Page | Question |
|---|---|---|
| HawkAI Review / Approve Actions queue | HawkAI | Which actions may the AI propose (texts, tasks, stage moves)? Who approves them? |
| HawkAI source filters | HawkAI | Which sources should the filter list (County, Podio, BatchLeads, Documents)? |
| Subscription and billing | Settings | Which plan or billing system should be shown? HushHawk does not bill anyone today. |
| Google Meet and Teams recordings | Video Meetings | Zoom is built. Add Meet or Teams only if the client uses them instead. |
| Mail print vendors | Direct Mail → Production | In-house printing is built. Should USPS full service or a third-party printer be added? |
| Direct Mail A/B tests and list filters | Direct Mail | The audience comes from recorded signals today. Do they want A/B letter tests, or owner-type, equity and Do Not Mail filters? |
| Time Saved and Est. Value rates | Automations | Shown at 5 minutes saved per run and $40 an hour. Are those the right numbers? |

## D. Notes from the December 11 slide audit

All 25 slides were checked against their pages. Two kinds of difference remain:

- **Data the system does not hold.** These panels say what is missing instead of showing invented numbers: comps on Acquisitions, website visits in the Marketing funnel, call, text, web-form and email response channels on Direct Mail, and the map image on Direct Mail, which shows a coverage list instead.
- **Equivalent features.** Some features have different wording, for example "Inspection & Rehab Scope" in place of separate inspection and rehab rows, and "Offer vs 70% rule" in place of comp support.
