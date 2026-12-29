import express from 'express';
import cors from 'cors';
import { apiRouter } from './routes/api.js';
import { wwRouter } from './routes/wewebAdapter.js';
import { RbacService } from './services/rbacService.js';
import { db } from './store/database.js';
import { pool } from './store/pgClient.js';
import { PodioSyncService } from './services/podioSyncService.js';
import { LeadLinkService } from './services/leadLinkService.js';
import { LeadClassifierService } from './services/leadClassifierService.js';
import { CountyRollService } from './services/countyRollService.js';
import { CountyParcelService } from './services/countyParcelService.js';
import { BackupService } from './services/backupService.js';
import { AlertService } from './services/alertService.js';
import { HealthService } from './services/healthService.js';
import { securityHeaders, sanitizeServerErrors, redactUrl } from './middleware/hardening.js';
import { ConnectorService } from './services/connectorService.js';
import { GraphService } from './services/graphService.js';
import { requireSession, bearerToken, loginRateLimit } from './middleware/auth.js';
import { AutomationService } from './services/automationService.js';
import { CompsService } from './services/compsService.js';
import { createScheduler } from './services/jobScheduler.js';
import { CountyFilesService } from './services/countyFilesService.js';
import { AppointmentService } from './services/appointmentService.js';
import { runCommFollowUps } from './services/commFollowUp.js';
import { ConnectionHealth } from './services/integrationHub.js';
import { PushService } from './services/pushService.js';

const app = express();
const PORT = process.env.PORT || 3001;

// Browsers may only call the API from the configured origins. Same-origin requests (the bundled app) need no CORS.
const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(o => o.trim()).filter(Boolean);
app.use(cors({ origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)) }));
app.disable('x-powered-by');
app.use(securityHeaders);
app.use(sanitizeServerErrors);
app.use(express.json({ limit: '10mb', verify: (req, res, buf) => { req.rawBody = buf; } })); // the raw body is needed to check Meta's webhook signature
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logger
app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - start;
        if (!req.url.startsWith('/favicon')) {
            console.log(`[API] ${req.method} ${redactUrl(req.url)} -> ${res.statusCode} (${duration}ms)`);
        }
    });
    next();
});

// Root ping
app.get('/', (req, res) => {
    res.json({ service: 'HushHawk API', health: '/api/v1/health' });
});

// Mount /api/v1 and /api for seamless webhook and API compatibility
app.use('/api/v1', apiRouter);
app.use('/api', apiRouter);

// Auth login endpoint
app.post('/api/auth/login', (req, res, next) => loginRateLimit(req, res, next), async (req, res) => {
    try {
        const { email, password } = req.body;
        const result = await RbacService.authenticate({ email, password });
        res.json({ ok: true, ...result });
    } catch (err) {
        res.status(401).json({ ok: false, error: err.message });
    }
});

app.get('/api/auth/get-session', async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
        const token = bearerToken(req);
        const session = await RbacService.getSession(token);
        if (!session) return res.json(null);
        res.json({ user: session.user, session: { userId: session.user.id, expiresAt: session.expiresAt } });
    } catch (error) {
        next(error);
    }
});

// Mount /ww and /api/ww adapter for WeWeb frontend table-views and workflows
app.use('/ww', requireSession, wwRouter);
app.use('/api/ww', requireSession, wwRouter);

// Error handler
app.use((err, req, res, next) => {
    console.error('[API Error]', err);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
});

// ---------------------------------------------------------------------------
// Background automation: keep data current without anyone clicking Sync.
// Each job is guarded against overlapping runs and logs failures instead of hiding them.
// ---------------------------------------------------------------------------
const schedule = createScheduler({ onResult: (name, error) => AlertService.jobResult(name, error) });

function startScheduler() {
    const minutes = name => Math.max(1, Number.parseInt(process.env[name] ?? '', 10) || 0);
    const podioEvery = minutes('PODIO_SYNC_INTERVAL_MIN');
    if (podioEvery && process.env.PODIO_CLIENT_ID && process.env.PODIO_APP_TOKEN) {
        schedule('podio-sync', podioEvery * 60_000, async () => {
            let result;
            try {
                result = await PodioSyncService.syncAll();
            } catch (error) {
                await HealthService.recordSync('podio', false, error).catch(() => {});
                throw error;
            }
            if (!result.ok) {
                const error = new Error('Podio sync could not read leads, properties or conversations. Check the Podio connection.');
                await HealthService.recordSync('podio', false, error).catch(() => {});
                throw error;
            }
            await HealthService.recordSync('podio', true).catch(() => {});
            console.log(`[Scheduler:podio-sync] ${JSON.stringify(result.counts)}`);
            await LeadClassifierService.classifyAll().catch(error => console.error('[Scheduler:lead-classify]', error.message));
            const linked = await LeadLinkService.linkFromConversations().catch(error => ({ error: error.message }));
            console.log(`[Scheduler:lead-link] ${JSON.stringify({ ...linked, notFound: linked.notFound?.length })}`);
        });
    }
    // Once a day the whole Podio message history is checked, so nothing that was missed stays missing.
    if (podioEvery && process.env.PODIO_CLIENT_ID && process.env.PODIO_APP_TOKEN) {
        schedule('podio-history', 24 * 60 * 60_000, async () => {
            const count = await PodioSyncService.syncCommunications(100, { full: true });
            console.log(`[Scheduler:podio-history] ${count} messages checked`);
        });
    }
    // The county roll changes slowly; check the registered properties twice a day.
    schedule('county-roll', 12 * 60 * 60_000, async () => {
        const result = await CountyRollService.refreshAll();
        console.log(`[Scheduler:county-roll] ${JSON.stringify({ ...result, failed: result.failed.length })}`);
        await pool.query(`INSERT INTO ops.kv_store (key, value, updated_at) VALUES ('county-scan:last', $1::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
            [JSON.stringify({ at: new Date().toISOString(), checked: result.checked, eventsCreated: result.eventsCreated, eventsResolved: result.eventsResolved, notOnRoll: result.notOnRoll, failedCount: result.failed.length, by: 'Scheduler' })]).catch(() => {});
    });
    // Appointment reminders: the people responsible, and the client when sending was turned on for that meeting.
    schedule('event-reminders', 60_000, async () => {
        const sent = await AppointmentService.runReminders();
        if (sent.team || sent.client) console.log(`[Scheduler:event-reminders] ${JSON.stringify(sent)}`);
    }, { now: true });
    // Unanswered messages: back to unread a minute after being opened without a reply, Snoozed after 18 hours, hourly reminders.
    // Every new alert also goes to the computers and phones that turned device alerts on.
    schedule('push-alerts', 20_000, async () => {
        const r = await PushService.dispatch();
        if (r.sent) console.log(`[Scheduler:push-alerts] ${JSON.stringify(r)}`);
    });
    schedule('comm-follow-ups', 30_000, async () => {
        const r = await runCommFollowUps();
        if (r.unreadAgain.length || r.snoozed.length || r.reminded.length) console.log(`[Scheduler:comm-follow-ups] ${JSON.stringify({ unreadAgain: r.unreadAgain.length, snoozed: r.snoozed.length, reminded: r.reminded })}`);
    });
    // A compressed copy of the whole database goes to the private S3 bucket once a day (only when storage is configured).
    if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
        schedule('db-backup', 60 * 60_000, async () => {
            const result = await BackupService.runIfDue();
            if (result) console.log(`[Scheduler:db-backup] ${result.key} ${result.bytes} bytes, ${result.rows} rows, pruned ${result.pruned}`);
        });
    }
    // Connections: renew every outside sign-in once a day (keeps Webex's 90-day sign-in alive) and flag any that broke.
    schedule('connections', 24 * 60 * 60_000, async () => {
        console.log(`[Scheduler:connections] ${JSON.stringify(await ConnectionHealth.checkAll())}`);
    });
    // Owner inactivity: look for open seller leads that have gone quiet, every 6 hours.
    schedule('owner-inactivity', 6 * 60 * 60_000, async () => {
        const result = await AutomationService.checkInactiveLeads();
        if (result.rules) console.log(`[Scheduler:owner-inactivity] ${JSON.stringify(result)}`);
    });
    schedule('connectors', 5 * 60_000, async () => {
        const results = await ConnectorService.runDue();
        if (results.length) console.log(`[Scheduler:connectors] ran ${results.length} connector(s)`);
    });
    // The two long county jobs come last, so they hold up nothing else after a restart.
    // County lead finder: every parcel of each priority county is read from the state roll and scored once a week.
    schedule('county-parcels', 6 * 60 * 60_000, async () => {
        const { rows: [saved] } = await pool.query(`SELECT value FROM ops.app_settings WHERE key = 'countyFocus'`);
        const codes = Array.isArray(saved?.value?.codes) && saved.value.codes.length ? saved.value.codes : ['DUV'];
        for (const code of codes.filter(c => CountyParcelService.countyNumber(c))) {
            const last = await CountyParcelService.lastGoodPull(code);
            if (last && Date.now() - new Date(last).getTime() < 7 * 24 * 60 * 60_000) continue;
            if (CountyParcelService.isRunning(code)) continue;
            const { job: pull } = await CountyParcelService.start(code, { actor: 'Scheduler' });
            const result = await pull;
            console.log(`[Scheduler:county-parcels] ${JSON.stringify(result)}`);
        }
    });
    // The county publishes its sales and building files once a month. Checked twice a day, loaded only when a newer file is out.
    schedule('county-sales', 12 * 60 * 60_000, async () => {
        const result = await CountyFilesService.refresh('DUV');
        const filled = await CountyFilesService.fillProperties();
        console.log(`[Scheduler:county-sales] ${JSON.stringify({ ...result, filled })}`);
        const comps = await CompsService.prepare();
        if (comps) console.log(`[Scheduler:county-sales] comps prepared for ${comps} properties`);
    });
    if (GraphService.isConfigured()) {
        schedule('graph-outbox', 30_000, async () => {
            const result = await GraphService.syncOutbox();
            if (result.published || result.failed) console.log(`[Scheduler:graph-outbox] published=${result.published} failed=${result.failed}`);
        }, { now: true });
    }
}

async function main() {
    await pool.query('SELECT 1'); // fail fast when the database is unreachable
    await db.load();
    const server = app.listen(PORT, () => {
        console.log(`HushHawk API listening on :${PORT}`);
        startScheduler();
    });
    const shutdown = async () => {
        server.close();
        try { await db.flush(); } finally { await pool.end().catch(() => {}); process.exit(0); }
    };
    process.once('SIGTERM', shutdown);
}

// A stray rejected promise (a failed outside call nobody awaited) is logged instead of taking the API down.
process.on('unhandledRejection', reason => {
    console.error('[HushHawk] Unhandled promise rejection:', reason instanceof Error ? reason.stack : reason);
});
// After a truly uncaught exception the process state is unknown: log it and exit so PM2 starts a clean process.
process.on('uncaughtException', error => {
    console.error('[HushHawk] Uncaught exception, restarting:', error.stack || error);
    process.exit(1);
});

main().catch(error => {
    console.error('Failed to start HushHawk API:', error.message);
    process.exit(1);
});

export default app;
