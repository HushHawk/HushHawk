/**
 * Slack: meeting messages for the team channel.
 * Slack cannot start a huddle from outside, so HushHawk posts to one channel through a Slack incoming webhook:
 * a message when a video meeting is scheduled, and a reminder 15 minutes before it starts.
 * Set SLACK_WEBHOOK_URL (https://hooks.slack.com/services/...) on the server; remove it to turn Slack messages off.
 * Nothing here ever stops a meeting from saving: a Slack problem is logged and the save goes on.
 */
const TZ = 'America/New_York';
const HOOK = /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_/-]+$/;

export const SLACK_REMINDER_MINUTES = 15;

const webhook = () => String(process.env.SLACK_WEBHOOK_URL || '').trim();
const when = at => `${at.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' })} at ${at.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })} ET`;
// Slack's link syntax uses <, > and |; plain text must not be able to open a link of its own.
const clean = s => String(s || '').replace(/[<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
const appName = (event = {}) => {
    const u = String(event.meetingUrl || '');
    return event.meetingApp === 'meet' || /meet\.google\.com/.test(u) ? 'Google Meet' : event.meetingApp === 'zoom' || /zoom\.us/.test(u) ? 'Zoom' : event.meetingApp === 'webex' || /webex\.com/.test(u) ? 'Webex' : /jit\.si/.test(u) ? 'Elite Meeting Room' : /teams\.microsoft|teams\.live/.test(u) ? 'Teams' : 'the meeting';
};
const safeUrl = u => (/^https:\/\/[^\s<>|]+$/.test(String(u || '')) ? String(u) : '');

export const Slack = {
    configured: () => HOOK.test(webhook()),

    /** Only video meetings (events with a join link) are posted. */
    wants: event => Boolean(event && !event.completed && safeUrl(event.meetingUrl)),

    /** The text posted to the channel. kind: new | reminder */
    message(event, at, kind = 'new') {
        const url = safeUrl(event.meetingUrl), app = appName(event);
        const head = kind === 'reminder' ? `:alarm_clock: *Starting in ${SLACK_REMINDER_MINUTES} minutes:* ${clean(event.title)}` : `:calendar: *New meeting:* ${clean(event.title)}`;
        const lines = [head, `${at ? when(at) : clean(event.dateString || event.date)}${event.durationMinutes ? ` · ${Number(event.durationMinutes)} min` : ''}`];
        if (event.rep) lines.push(`Team: ${clean(event.rep)}`);
        if (event.contactName) lines.push(`With: ${clean(event.contactName)}`);
        if (url) lines.push(`<${url}|Join on ${app}>`);
        return lines.join('\n');
    },

    async post(text) {
        if (!Slack.configured()) return { ok: false, skipped: true };
        const res = await fetch(webhook(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, unfurl_links: false }), signal: AbortSignal.timeout(10000) });
        const body = await res.text().catch(() => '');
        if (!res.ok) throw new Error(`Slack did not take the message (${res.status}${body ? ': ' + body.slice(0, 80) : ''}).`);
        return { ok: true };
    },

    /** Posts a new meeting. Never throws: the meeting is already saved. */
    async announce(event, at) {
        if (!Slack.configured() || !Slack.wants(event)) return { ok: false, skipped: true };
        try { return await Slack.post(Slack.message(event, at, 'new')); } catch (e) { console.error('[Slack] meeting not posted:', e.message); return { ok: false, error: e.message }; }
    },

    /** Settings check: only confirms the webhook is set, so "test all" never posts to the channel. */
    async test() {
        if (!webhook()) throw new Error('Set SLACK_WEBHOOK_URL on the server (Slack app, Incoming Webhooks, Add New Webhook to Workspace).');
        if (!Slack.configured()) throw new Error('SLACK_WEBHOOK_URL must be a https://hooks.slack.com/services/... address.');
        return 'Slack webhook is set. Meeting messages and 15-minute reminders go to its channel.';
    }
};
