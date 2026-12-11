import { randomUUID } from 'node:crypto';
import { pool } from '../store/pgClient.js';

export const automationTriggers = {
    manual: 'Manual only',
    batchleads_lead: 'BatchLeads lead saved',
    podio_lead: 'Podio lead saved',
    county_signal: 'New county record (any signal)',
    signal_fc: 'New foreclosure signal',
    signal_code: 'New code violation signal',
    signal_tax: 'New tax delinquency signal',
    signal_prb: 'New probate signal',
    signal_vac: 'New vacant property signal',
    signal_expl: 'New expired listing signal',
    owner_inactive: 'Seller lead inactive (no call, text or email for N days)'
};

export const DEFAULT_INACTIVE_DAYS = 30;
const CLOSED_LEAD_STATUSES = ['LOST', 'CLOSED', 'DEAD', 'DO_NOT_CONTACT', 'SOLD'];
const inactiveDaysOf = controls => {
    const n = Number.parseInt(controls?.inactiveDays, 10);
    return Number.isFinite(n) && n >= 1 && n <= 365 ? n : DEFAULT_INACTIVE_DAYS;
};
export const automationActions = {
    notification: 'Create an in-app alert',
    task: 'Create a follow-up task'
};

/** Open seller leads (the app's SELLER and NEEDS_REVIEW kinds, not businesses or automated senders) with no call, text or email (either direction) for at least `days` days. */
async function findInactiveLeads(days) {
    const { rows } = await pool.query(
        `SELECT l.lead_id, coalesce(nullif(pe.full_name, ''), nullif(l.metadata->>'name', ''), 'Seller lead') AS name,
                coalesce(p.address_line1, nullif(l.metadata->>'address', '')) AS address,
                coalesce(a.last_at, l.created_at) AS last_at
           FROM core.leads l
           LEFT JOIN core.people pe ON pe.person_id = l.person_id
           LEFT JOIN core.properties p ON p.property_id = l.property_id
           LEFT JOIN LATERAL (
               SELECT max(i.occurred_at) AS last_at FROM core.interactions i
                WHERE i.lead_id = l.lead_id OR (l.person_id IS NOT NULL AND i.person_id = l.person_id)
           ) a ON true
          WHERE l.lead_kind IN ('SELLER', 'NEEDS_REVIEW')
            AND upper(coalesce(l.status, '')) <> ALL($1::text[])
            AND coalesce(a.last_at, l.created_at) < now() - make_interval(days => $2)`,
        [CLOSED_LEAD_STATUSES, days]);
    return rows;
}

function ruleText(value, label, maxLength, required = true) {
    const result = typeof value === 'string' ? value.trim() : '';
    if ((required && !result) || result.length > maxLength) {
        throw Object.assign(new Error(`${label} must be ${required ? '1–' : 'at most '}${maxLength} characters.`), { status: 400 });
    }
    return result;
}

function validateRule(rule) {
    if (!Object.hasOwn(automationTriggers, rule.trigger_code) || !Object.hasOwn(automationActions, rule.action_code)) {
        throw Object.assign(new Error('Choose a supported trigger and action.'), { status: 400 });
    }
    if (typeof rule.enabled !== 'boolean') {
        throw Object.assign(new Error('Enabled must be true or false.'), { status: 400 });
    }
    return [
        ruleText(rule.name, 'Name', 100),
        ruleText(rule.description, 'Description', 500, false),
        rule.trigger_code,
        rule.action_code,
        ruleText(rule.action_text, 'Action text', 180),
        rule.enabled
    ];
}

const notFound = () => Object.assign(new Error('Automation rule not found.'), { status: 404 });

async function execute(rule, event) {
    const client = await pool.connect();
    const start = performance.now();
    try {
        await client.query('BEGIN');
        const { rows: [current] } = await client.query(
            'SELECT * FROM ops.automation_rules WHERE rule_id = $1 AND archived_at IS NULL FOR SHARE',
            [rule.rule_id]
        );
        if (!current || !current.enabled || (event.trigger !== 'manual' && current.trigger_code !== event.trigger)) {
            await client.query('ROLLBACK');
            return null;
        }
        const { rows: [run] } = await client.query(
            `INSERT INTO ops.automation_runs (rule_id, rule_name, trigger_code, action_code, event_key,
                 target, actor, status, duration_ms)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'failed', 0)
             ON CONFLICT (rule_id, event_key) DO NOTHING RETURNING run_id`,
            [current.rule_id, current.name, event.trigger, current.action_code, event.key, event.target, event.actor]
        );
        if (!run) {
            await client.query('COMMIT');
            return null;
        }

        const resultId = randomUUID();
        let error = null;
        await client.query('SAVEPOINT automation_action');
        try {
            const text = event.target ? `${current.action_text} — ${event.target}` : current.action_text;
            if (current.action_code === 'notification') {
                await client.query(
                    `INSERT INTO ops.notifications (notification_id, title, body, category, icon, color, action_url, metadata)
                     VALUES ($1, $2, $3, 'AUTOMATION', 'zap', 'gold', $4, $5)`,
                    [resultId, current.name, text, event.leadId ? '/seller-leads' : '/automations',
                        JSON.stringify({ runId: run.run_id, leadId: event.leadId })]
                );
            } else {
                await client.query(
                    `INSERT INTO core.tasks (task_id, title, status, category, priority, is_completed, due_date,
                         linked_entity_type, linked_entity_id)
                     VALUES ($1, $2, 'PENDING', 'Follow-Up', 'Medium', false, now() + interval '1 day', $3, $4)`,
                    [resultId, text, event.leadId ? 'LEAD' : null, event.leadId ?? null]
                );
            }
        } catch (err) {
            await client.query('ROLLBACK TO SAVEPOINT automation_action');
            console.error('[Automation action failed]', run.run_id, err.message);
            error = current.action_code === 'notification' ? 'Could not create the alert.' : 'Could not create the follow-up task.';
        }
        const { rows: [result] } = await client.query(
            `UPDATE ops.automation_runs SET status = $2, result_id = $3, error = $4, duration_ms = $5
             WHERE run_id = $1 RETURNING *`,
            [run.run_id, error ? 'failed' : 'succeeded', error ? null : resultId, error, Math.round(performance.now() - start)]
        );
        await client.query('COMMIT');
        if (error) await autoPauseIfFailing(current.rule_id).catch(e => console.error('[Automation auto-pause check failed]', e.message));
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

// Auto-pause on error: when the admin turns it on (ops.app_settings 'automation_controls'), a rule whose
// failure rate over its last 20 runs reaches 5% (with at least 5 runs) is paused so it stops creating bad work.
async function autoPauseIfFailing(ruleId) {
    const { rows: [setting] } = await pool.query("SELECT value FROM ops.app_settings WHERE key = 'automation_controls'");
    if (!setting?.value?.autoPause) return;
    const { rows: [st] } = await pool.query(
        `SELECT count(*)::int AS n, count(*) FILTER (WHERE status = 'failed')::int AS failed
         FROM (SELECT status FROM ops.automation_runs WHERE rule_id = $1 ORDER BY created_at DESC LIMIT 20) r`, [ruleId]);
    if (st.n >= 5 && st.failed / st.n >= 0.05) {
        await pool.query('UPDATE ops.automation_rules SET enabled = false WHERE rule_id = $1 AND enabled', [ruleId]);
        console.warn('[Automation auto-paused]', ruleId, `${st.failed}/${st.n} recent runs failed`);
    }
}

export const AutomationService = {
    async list() {
        const [rules, runs, summary] = await Promise.all([
            pool.query(`SELECT a.*, count(r.run_id)::int AS runs_count,
                count(r.run_id) FILTER (WHERE r.status = 'succeeded')::int AS succeeded_count,
                max(r.created_at) AS last_run
                FROM ops.automation_rules a LEFT JOIN ops.automation_runs r USING (rule_id)
                WHERE a.archived_at IS NULL GROUP BY a.rule_id ORDER BY a.created_at DESC`),
            pool.query('SELECT * FROM ops.automation_runs ORDER BY created_at DESC, run_id DESC LIMIT 50'),
            pool.query(`SELECT count(*)::int AS executions,
                count(*) FILTER (WHERE status = 'succeeded')::int AS succeeded,
                round(avg(duration_ms))::int AS avg_duration
                FROM ops.automation_runs WHERE created_at >= now() - interval '24 hours'`)
        ]);
        const [{ rows: [month] }, controls] = await Promise.all([
            pool.query(`SELECT count(*)::int AS runs, count(*) FILTER (WHERE status = 'succeeded')::int AS succeeded,
                count(*) FILTER (WHERE status = 'failed')::int AS failed, count(*) FILTER (WHERE status NOT IN ('succeeded', 'failed'))::int AS review
                FROM ops.automation_runs WHERE created_at >= now() - interval '30 days'`),
            pool.query("SELECT value FROM ops.app_settings WHERE key = 'automation_controls'").then(r => r.rows[0]?.value || {}).catch(() => ({}))
        ]);
        return { automations: rules.rows, runs: runs.rows, metrics: summary.rows[0], month, controls: { autoPause: Boolean(controls.autoPause), inactiveDays: inactiveDaysOf(controls), minutesPerRun: Number(controls.minutesPerRun) || 5, hourlyRate: Number(controls.hourlyRate) || 40, inactiveNow: await findInactiveLeads(inactiveDaysOf(controls)).then(r => r.length).catch(() => null) },
            triggers: automationTriggers, actions: automationActions };
    },

    async create(input) {
        const { rows: [rule] } = await pool.query(
            `INSERT INTO ops.automation_rules (name, description, trigger_code, action_code, action_text, enabled)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            validateRule({ ...input, enabled: input.enabled ?? true })
        );
        return rule;
    },

    async update(id, changes) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const { rows: [before] } = await client.query(
                'SELECT * FROM ops.automation_rules WHERE rule_id::text = $1 AND archived_at IS NULL FOR UPDATE', [id]);
            if (!before) throw notFound();
            const values = validateRule({ ...before, ...changes });
            const { rows: [rule] } = await client.query(
                `UPDATE ops.automation_rules SET name = $2, description = $3, trigger_code = $4,
                    action_code = $5, action_text = $6, enabled = $7
                 WHERE rule_id = $1 RETURNING *`, [before.rule_id, ...values]);
            await client.query('COMMIT');
            return rule;
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    },

    async archive(id) {
        const result = await pool.query(
            'UPDATE ops.automation_rules SET archived_at = now(), enabled = false WHERE rule_id::text = $1 AND archived_at IS NULL',
            [id]);
        if (!result.rowCount) throw notFound();
    },

    async runManual(id, actor) {
        const { rows: [rule] } = await pool.query(
            'SELECT rule_id FROM ops.automation_rules WHERE rule_id::text = $1 AND archived_at IS NULL', [id]);
        if (!rule) throw notFound();
        const result = await execute(rule, { trigger: 'manual', key: randomUUID(), actor, target: null });
        if (!result) throw Object.assign(new Error('Enable the rule before running it.'), { status: 409 });
        return result;
    },

    /**
     * Owner inactivity: every open seller lead whose last call, text or email (either direction) is older than the
     * configured number of days, or that never had one and was created that long ago. The event key includes the
     * date of the last activity, so a rule fires once per quiet stretch and again only after new contact goes quiet.
     */
    async checkInactiveLeads() {
        const { rows: rules } = await pool.query(
            "SELECT rule_id FROM ops.automation_rules WHERE trigger_code = 'owner_inactive' AND enabled AND archived_at IS NULL");
        if (!rules.length) return { rules: 0, inactive: 0, fired: 0 };
        const { rows: [setting] } = await pool.query("SELECT value FROM ops.app_settings WHERE key = 'automation_controls'");
        const days = inactiveDaysOf(setting?.value);
        const leads = await findInactiveLeads(days);
        let fired = 0;
        for (const lead of leads) {
            const quietDays = Math.floor((Date.now() - new Date(lead.last_at).getTime()) / 86400e3);
            const target = `${lead.name}${lead.address ? `, ${lead.address}` : ''} (no contact for ${quietDays} days)`;
            const event = { trigger: 'owner_inactive', key: `owner_inactive:${lead.lead_id}:${new Date(lead.last_at).toISOString().slice(0, 10)}`,
                leadId: lead.lead_id, target, actor: 'Automation engine' };
            const results = await Promise.allSettled(rules.map(rule => execute(rule, event)));
            fired += results.filter(r => r.status === 'fulfilled' && r.value).length;
            for (const r of results) if (r.status === 'rejected') console.error('[Automation event failed] owner_inactive', r.reason.message);
        }
        return { rules: rules.length, days, inactive: leads.length, fired };
    },

    /** A new county signal was recorded: run "any signal" rules and the rules for that signal type. */
    async onCountySignal({ pillarCode, eventId, target }) {
        const specific = 'signal_' + String(pillarCode || '').toLowerCase();
        await this.onLeadSaved('county_signal', { leadId: null, eventId, target });
        if (Object.hasOwn(automationTriggers, specific)) await this.onLeadSaved(specific, { leadId: null, eventId, target });
    },

    async onLeadSaved(trigger, { leadId, eventId, target }) {
        try {
            const { rows } = await pool.query(
                'SELECT rule_id FROM ops.automation_rules WHERE trigger_code = $1 AND enabled AND archived_at IS NULL',
                [trigger]);
            const event = { trigger, key: `${trigger}:${eventId || leadId}`, leadId, target, actor: 'Automation engine' };
            const results = await Promise.allSettled(rows.map(rule => execute(rule, event)));
            for (const result of results) {
                if (result.status === 'rejected') console.error('[Automation event failed]', trigger, result.reason.message);
            }
        } catch (error) {
            // The imported lead is already committed and remains available for review.
            console.error('[Automation dispatch failed]', trigger, error.message);
        }
    }
};
