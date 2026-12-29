-- Foreclosure signal (FORE), Duval first. Follows Alex's "Duval foreclosure field guide" (Dec 28 2026) and its CSV templates:
-- Batch_Log, Document_Manifest, Event_Import and Signal_Map. One court case can carry many events; every event keeps its source,
-- original dates and version. IDs are text so leading zeros survive. Unknown dates stay NULL, never zero.

CREATE SCHEMA IF NOT EXISTS fore;

-- No new pillar row: the master guide's 29 live pillars stay as they are (FC is the foreclosure pillar there). FORE is the field guide's
-- stage family and the CrownKey segment it asks for (HH-County-Parcel-FORE-Lead-Event).

-- The 20 stage codes from Signal_Map.csv.
CREATE TABLE IF NOT EXISTS fore.signal_map (
    signal_id      TEXT PRIMARY KEY,
    label          TEXT NOT NULL,
    interpretation TEXT NOT NULL,
    stage_group    TEXT NOT NULL,
    plain_language TEXT NOT NULL,
    sort           INT NOT NULL
);
INSERT INTO fore.signal_map (signal_id, label, interpretation, stage_group, plain_language, sort) VALUES
 ('FORE-01','Complaint filed','Confirm relief sought. Save filing date and lien type.','Pre-foreclosure / First public filings','The plaintiff files suit. Verify the complaint seeks foreclosure.',1),
 ('FORE-02','Lis pendens','Match recorded instrument. Pending if only docket evidence exists.','Pre-foreclosure / First public filings','Recorded notice of a property dispute. Check the lawsuit type.',2),
 ('FORE-03','Summons issued','Track defendant, original or alias and issue date.','Pre-foreclosure / Active lawsuit before judgment','The court issues papers for delivery to a defendant.',3),
 ('FORE-04','Service returned','Record served, unserved or attempted for each party.','Pre-foreclosure / Active lawsuit before judgment','The return says who was served or why delivery failed.',4),
 ('FORE-05','Response filed','Separate answer, defenses and counterclaim.','Pre-foreclosure / Active lawsuit before judgment','A party files an answer, defense or counterclaim.',5),
 ('FORE-06','Default requested','A motion is pending until resolved.','Pre-foreclosure / Active lawsuit before judgment','A party asks for default against a defendant who did not respond.',6),
 ('FORE-07','Default entered','Verify named defendants and any later set-aside.','Pre-foreclosure / Active lawsuit before judgment','Default was entered against a named party. Check for reversal.',7),
 ('FORE-08','Judgment requested','Summary judgment motion only. Keep requested amount separate.','Pre-foreclosure / Active lawsuit before judgment','A party requests summary judgment. A decision is still pending.',8),
 ('FORE-09','Hearing listed','Save hearing type, date, time and continuance.','Pre-foreclosure / Active lawsuit before judgment','A hearing is on the calendar. Keep it separate from a sale date.',9),
 ('FORE-10','Judgment entered','Require entered judgment. Link amendments and vacatur.','Foreclosure judgment / Court decision','The court enters a foreclosure judgment. Check for a sale date.',10),
 ('FORE-11','Sale notice','Capture issue date, sale date and publication reference.','Auction / Schedule and changes','A notice announces the proposed sale details. Check later orders.',11),
 ('FORE-12','Publication proof','Match the actual sale notice. Exclude service publications.','Auction / Schedule and changes','Confirm the published notice concerns this sale, not service.',12),
 ('FORE-13','Sale scheduled','Require dated authority. Create one active occurrence per sale.','Auction / Schedule and changes','A dated order sets the auction. Track that sale separately.',13),
 ('FORE-14','Sale cancelled','Require confirmation. Stop reminders for the affected occurrence.','Auction / Schedule and changes','The sale was cancelled. Keep watching the case for a new date.',14),
 ('FORE-15','Sale reset','Link old and new dates. Rebuild reminders once.','Auction / Schedule and changes','The date changed. Retire old reminders and keep both dates.',15),
 ('FORE-16','Stay review','Flag bankruptcy or stay. Check effect and release with reviewer.','Review at any stage / Possible pause or resolution','Check a bankruptcy or stay filing and confirm what is paused.',16),
 ('FORE-17','Exit review','Check dismissal, satisfaction, release or redemption and scope.','Review at any stage / Possible pause or resolution','Verify whether dismissal, release or payment resolves this case.',17),
 ('FORE-18','Sale certified','Record certificate, purchaser and amount. Watch objections.','After auction / Sale, title and proceeds','The clerk files the sale certificate. Check for objections.',18),
 ('FORE-19','Title filed','Check grantee, filing and recording. Flag later reversals.','After auction / Sale, title and proceeds','Verify the certificate of title and the named new owner.',19),
 ('FORE-20','Distribution','Separate report, surplus claim, payment and order.','After auction / Sale, title and proceeds','Track surplus claims, orders and actual payments separately.',20)
ON CONFLICT (signal_id) DO NOTHING;

-- One row per source and window (Batch_Log.csv). A batch that is not complete writes no events and never moves the checkpoint.
CREATE TABLE IF NOT EXISTS fore.batches (
    batch_id            TEXT PRIMARY KEY,
    kind                TEXT NOT NULL CHECK (kind IN ('events', 'manifest')),
    source              TEXT NOT NULL,
    range_start         TIMESTAMPTZ,
    cutoff_at           TIMESTAMPTZ,
    received_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    previous_checkpoint TIMESTAMPTZ,
    expected_rows       INT,
    observed_rows       INT NOT NULL DEFAULT 0,
    new_records         INT NOT NULL DEFAULT 0,
    updated_records     INT NOT NULL DEFAULT 0,
    repeated_records    INT NOT NULL DEFAULT 0,
    rejected_records    INT NOT NULL DEFAULT 0,
    unresolved_files    INT NOT NULL DEFAULT 0,
    status              TEXT NOT NULL CHECK (status IN ('complete', 'partial', 'failed')),
    problems            JSONB NOT NULL DEFAULT '[]',
    file_name           TEXT,
    byte_size           INT,
    sha256              TEXT,
    reviewed_by         TEXT,
    created_by          TEXT NOT NULL
);

-- Last successful cutoff per source. The next load starts here minus seven days.
CREATE TABLE IF NOT EXISTS fore.checkpoints (
    source     TEXT PRIMARY KEY,
    cutoff_at  TIMESTAMPTZ NOT NULL,
    batch_id   TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per court case, keyed by the full uniform case number. Parcel link is set only when the RE# resolves on the roll.
CREATE TABLE IF NOT EXISTS fore.cases (
    case_id      TEXT PRIMARY KEY,
    aliases      TEXT[] NOT NULL DEFAULT '{}',
    court_status TEXT,
    county_code  TEXT NOT NULL DEFAULT 'DUV',
    parcel_re    TEXT,
    parcel_id    TEXT,
    match_state  TEXT NOT NULL DEFAULT 'unmatched' CHECK (match_state IN ('matched', 'unmatched', 'review')),
    crownkey     TEXT,
    hold         BOOLEAN NOT NULL DEFAULT FALSE,
    reviewer     TEXT,
    first_seen   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fore_cases_parcel ON fore.cases (county_code, parcel_id);

-- Normalized changes (Event_Import.csv). The same event from the same source and version is stored once, so replaying a batch is harmless.
CREATE TABLE IF NOT EXISTS fore.events (
    id               BIGSERIAL PRIMARY KEY,
    case_id          TEXT NOT NULL REFERENCES fore.cases (case_id),
    event_id         TEXT NOT NULL,
    signal_id        TEXT REFERENCES fore.signal_map (signal_id),
    raw_description  TEXT,
    effective_date   DATE,
    entered_date     DATE,
    recorded_raw     TEXT,
    recorded_at      TIMESTAMPTZ,
    sale_occurrence  INT,
    previous_sale_at TIMESTAMPTZ,
    sale_at          TIMESTAMPTZ,
    sale_status      TEXT,
    source           TEXT NOT NULL,
    source_url       TEXT,
    source_locator   TEXT,
    version          TEXT NOT NULL DEFAULT '',
    observed_at      TIMESTAMPTZ,
    review_reason    TEXT,
    content_hash     TEXT NOT NULL,
    backfill         BOOLEAN NOT NULL DEFAULT FALSE,
    batch_id         TEXT NOT NULL REFERENCES fore.batches (batch_id),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (case_id, source, event_id, version)
);
CREATE INDEX IF NOT EXISTS fore_events_case ON fore.events (case_id, effective_date DESC);

-- Each listed file or metadata-only line (Document_Manifest.csv). Attachments get their own row.
CREATE TABLE IF NOT EXISTS fore.documents (
    id             BIGSERIAL PRIMARY KEY,
    batch_id       TEXT NOT NULL REFERENCES fore.batches (batch_id),
    case_id        TEXT NOT NULL REFERENCES fore.cases (case_id),
    source         TEXT NOT NULL,
    source_url     TEXT,
    line_id        TEXT NOT NULL,
    document_id    TEXT,
    attachment_id  TEXT NOT NULL DEFAULT '',
    raw_label      TEXT,
    image_state    TEXT,
    expected_pages INT,
    observed_pages INT,
    status         TEXT NOT NULL CHECK (status IN ('verified', 'pending', 'restricted', 'missing', 'failed', 'no_image_listed')),
    file_path      TEXT,
    sha256         TEXT,
    version        TEXT NOT NULL DEFAULT '',
    reviewer       TEXT,
    reason         TEXT,
    content_hash   TEXT NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (case_id, source, line_id, attachment_id, version)
);

-- Team actions on a case (hold, release, reviewer, parcel link). Append only.
CREATE TABLE IF NOT EXISTS fore.case_log (
    id         BIGSERIAL PRIMARY KEY,
    case_id    TEXT NOT NULL REFERENCES fore.cases (case_id),
    action     TEXT NOT NULL,
    detail     TEXT,
    actor      TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fore_case_log_case ON fore.case_log (case_id, created_at DESC);
