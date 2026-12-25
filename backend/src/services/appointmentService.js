import crypto from 'node:crypto';
import { db } from '../store/database.js';
import { pool } from '../store/pgClient.js';
import { DeliveryService } from './deliveryService.js';
import { ComplianceService } from './complianceService.js';
import { logOutbound } from './conversationLog.js';
import { teamMembers, splitPeople } from './teamDirectory.js';
import { Slack, SLACK_REMINDER_MINUTES } from './slackService.js';

/**
 * Appointment and meeting messages, and reminders.
 * Nothing goes to a seller or client unless a person turned sending on for that event. The team's own reminders go to the people
 * responsible: the bell always, plus an email or a text when chosen.
 */
const TZ = 'America/New_York';
const MIN = 60000;

/** The instant of an Eastern date and time ("2026-12-22", "2:00 PM"), or null. */
export function easternInstant(date, time) {
    const t = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(String(time || '').trim());
    if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return null;
    let h = Number(t[1]); const ap = (t[3] || '').toLowerCase();
    if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
    const wall = Date.parse(`${date}T${String(h).padStart(2, '0')}:${t[2] || '00'}:00Z`);
    if (Number.isNaN(wall)) return null;
    const offset = at => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(at)).map(x => [x.type, x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - at; };
    let at = wall - offset(wall); at = wall - offset(at); // the second pass settles the days the clocks change
    return new Date(at);
}

/** Dates a repeating event falls on between two days (inclusive). */
export function occurrenceDates(event, from, to) {
    const r = event.repeat, start = event.date;
    if (!r?.freq) return start >= from && start <= to ? [start] : [];
    const [y, m, d] = start.split('-').map(Number), out = [];
    for (let i = 0; i < 1500; i++) {
        const day = r.freq === 'monthly' ? new Date(Date.UTC(y, m - 1 + i, d)) : new Date(Date.UTC(y, m - 1, d + i * (r.freq === 'daily' ? 1 : r.freq === 'biweekly' ? 14 : 7)));
        const iso = day.toISOString().slice(0, 10);
        if (iso > to || (r.until && iso > r.until)) break;
        if (iso >= from) out.push(iso);
    }
    return out;
}

const longDay = at => at.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric' });
const shortDay = at => at.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long', month: 'short', day: 'numeric' });
const clock = at => at.toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }) + ' ET';
const siteUrl = () => (process.env.DIRECT_MAIL_PUBLIC_URL ? new URL(process.env.DIRECT_MAIL_PUBLIC_URL).origin : 'https://hushhawk-kohl.vercel.app');
export const isVideo = e => Boolean(e.meetingUrl) || /video/i.test(e.type || '');

export function minutesLabel(n) {
    if (n % 1440 === 0) return n / 1440 === 1 ? '1 day' : `${n / 1440} days`;
    if (n % 60 === 0) return n / 60 === 1 ? '1 hour' : `${n / 60} hours`;
    return `${n} minutes`;
}

/** The exact message a seller or client gets. The preview uses this too, so what you see is what is sent. kind: new | changed | cancelled | reminder. */
export function composeMessage(event, kind, sender = {}, minutes = null) {
    const at = easternInstant(event.date, event.time);
    if (!at) throw Object.assign(new Error('Choose a date and time first.'), { status: 400 });
    const video = isVideo(event), what = video ? 'video meeting' : 'appointment';
    const subject = { new: `Your ${what} on ${shortDay(at)}`, changed: `New time for your ${what}: ${shortDay(at)}`, cancelled: `Your ${what} on ${shortDay(at)} is cancelled`, reminder: `Reminder: your ${what} is ${minutes ? 'in ' + minutesLabel(minutes) : 'on ' + shortDay(at)}` }[kind];
    const first = { new: `Your ${what} is set for ${longDay(at)} at ${clock(at)}.`, changed: `Your ${what} has moved. The new time is ${longDay(at)} at ${clock(at)}.`, cancelled: `Your ${what} on ${longDay(at)} at ${clock(at)} is cancelled.`, reminder: `This is a reminder of your ${what} on ${longDay(at)} at ${clock(at)}.` }[kind];
    const lines = [first];
    if (kind !== 'cancelled') {
        if (event.meetingUrl) lines.push(`Join here: ${event.meetingUrl}`);
        if (event.address) lines.push(video ? `Property: ${event.address}` : `Address: ${event.address}`);
        if (event.inviteToken && kind !== 'reminder') lines.push(`Add it to your calendar: ${siteUrl()}/api/v1/track/invite/${event.inviteToken}`);
    }
    const sign = [sender.name, sender.phone].filter(Boolean).join('\n');
    const text = [`Hi ${event.contactName || 'there'},`, lines.join('\n'), kind === 'cancelled' ? 'To pick another time, reply to this email.' : 'If you need to change the time, reply to this email.', sign].filter(Boolean).join('\n\n');
    const sms = [`Hi ${String(event.contactName || 'there').split(' ')[0]}, ${first.charAt(0).toLowerCase()}${first.slice(1)}`, kind !== 'cancelled' && event.meetingUrl ? `Join: ${event.meetingUrl}` : '', kind !== 'cancelled' && event.address ? (video ? 'Property: ' : 'Address: ') + event.address : '', sender.name || ''].filter(Boolean).join('\n');
    return { subject, text, sms };
}

/** The calendar file behind "Add it to your calendar". */
export function inviteFile(event) {
    const at = easternInstant(event.date, event.time), z = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const esc = v => String(v || '').replace(/[\\;,]/g, x => '\\' + x).replace(/\r?\n/g, '\\n');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HushHawk//Appointments//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:hh-${event.id}@hushhawk`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(at)}`, `DTEND:${z(new Date(at.getTime() + (event.durationMinutes || 60) * MIN))}`,
        `SUMMARY:${esc(isVideo(event) ? 'Video meeting' : 'Appointment')}`, `LOCATION:${esc(event.meetingUrl || event.address)}`, `DESCRIPTION:${esc([event.meetingUrl ? 'Join: ' + event.meetingUrl : '', event.address].filter(Boolean).join('\n'))}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

export const cleanMinutes = v => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isInteger(n) && n >= 5 && n <= 60 * 24 * 14))].sort((a, b) => b - a).slice(0, 6);

export class AppointmentService {
    /** Sends one message to the event's seller or client by each chosen channel, and keeps the result on the event. */
    static async notify(event, { kind = 'new', channels = ['email'], sender = {}, user = null, minutes = null }) {
        if (!event.inviteToken) event.inviteToken = crypto.randomBytes(16).toString('hex');
        const msg = composeMessage(event, kind, sender, minutes), results = [];
        for (const channel of [...new Set(channels)].filter(c => c === 'email' || c === 'text')) {
            const to = channel === 'email' ? event.contactEmail : event.phone, entry = { id: crypto.randomUUID(), at: new Date().toISOString(), kind, channel, to: to || '', by: sender.name || 'HushHawk' };
            try {
                if (!to) throw new Error(channel === 'email' ? 'No email address on this appointment.' : 'No phone number on this appointment.');
                const gate = await ComplianceService.evaluateOutboundRequest({ channel: channel === 'email' ? 'EMAIL' : 'TEXT', ...(channel === 'email' ? { recipientEmail: to } : { recipientPhone: to }), personId: null, user });
                if (!gate.allowed) throw new Error(gate.checks.find(c => !c.passed)?.reason || 'This contact cannot be messaged.');
                const sent = channel === 'email' ? await DeliveryService.email({ to, subject: msg.subject, text: msg.text, leadName: event.contactName, propertyAddress: event.address })
                    : await DeliveryService.text({ to, message: msg.sms, leadName: event.contactName, propertyAddress: event.address });
                if (!sent?.success) throw new Error(sent?.error || 'The message could not be sent.');
                entry.status = 'SENT'; entry.via = sent.provider;
                await logOutbound({ channel: channel === 'email' ? 'EMAIL' : 'TEXT', to, name: event.contactName, address: event.address, propertyId: event.propertyId || null, subject: msg.subject, text: channel === 'email' ? msg.text : msg.sms, actor: sender.name, itemId: sent.itemId || null })
                    .catch(e => console.error('[Appointments] sent, but not added to the conversation:', e.message));
            } catch (error) { entry.status = 'FAILED'; entry.error = String(error.message).slice(0, 240); }
            results.push(entry);
        }
        event.sends = [...(event.sends || []), ...results].slice(-40);
        db.persist();
        return results;
    }

    /** Everything due now. Called every minute. A reminder is claimed in the database first, so it is sent at most once. */
    static async runReminders(now = new Date()) {
        const day = d => d.toLocaleDateString('en-CA', { timeZone: TZ }), out = { team: 0, client: 0 };
        const from = day(now), to = day(new Date(now.getTime() + 15 * 86400000));
        let members = null;
        for (const event of db.data.crm.calendar_events) {
            const team = cleanMinutes(event.reminders), client = event.clientReminders ? [1440, 30] : [];
            const slack = Slack.configured() && Slack.wants(event) ? [SLACK_REMINDER_MINUTES] : [];
            if (event.completed || event.status === 'Canceled' || (!team.length && !client.length && !slack.length)) continue;
            for (const date of occurrenceDates(event, from, to)) {
                const at = easternInstant(date, event.time); if (!at) continue;
                const due = n => { const t = at.getTime() - n * MIN; return now.getTime() >= t && now < at && new Date(event.reminders_set_at || event.created_at).getTime() <= t; };
                const claim = async key => (await pool.query('INSERT INTO ops.reminders_sent (reminder_key) VALUES ($1) ON CONFLICT DO NOTHING RETURNING reminder_key', [`${event.id}|${date} ${event.time}|${key}`])).rowCount === 1;
                const done = (key, result) => pool.query('UPDATE ops.reminders_sent SET result = $2 WHERE reminder_key = $1', [`${event.id}|${date} ${event.time}|${key}`, JSON.stringify(result)]);
                const teamDue = team.filter(due);
                if (teamDue.length) {
                    const n = Math.min(...teamDue); // after a restart only the closest reminder is worth sending
                    members ||= await teamMembers('*');
                    for (const name of splitPeople(event.rep)) {
                        const key = `team|${name}|${n}`; if (!await claim(key)) continue;
                        const who = members.find(m => m.name.toLowerCase() === name.toLowerCase()), body = `${event.title} is at ${clock(at)} on ${longDay(at)}.${event.address ? ' ' + event.address + '.' : ''}${event.contactName ? ' With ' + event.contactName + '.' : ''}`;
                        await pool.query(`INSERT INTO ops.notifications (title, body, category, priority, color, icon, action_url, recipient) VALUES ($1, $2, 'CALENDAR', 'HIGH', 'gold', 'calendar', '/calendar', $3)`, [`In ${minutesLabel(Math.max(1, Math.round((at - now) / MIN)))}: ${event.title}`.slice(0, 250), body, name]);
                        let also = null;
                        if (event.remindBy === 'email' && who?.email) also = await DeliveryService.email({ to: who.email, subject: `Reminder: ${event.title}`, text: `${body}${event.meetingUrl ? '\nJoin: ' + event.meetingUrl : ''}` }).catch(e => ({ success: false, error: e.message }));
                        if (event.remindBy === 'text' && who?.phone) also = await DeliveryService.text({ to: who.phone, message: `${body}${event.meetingUrl ? '\nJoin: ' + event.meetingUrl : ''}` }).catch(e => ({ success: false, error: e.message }));
                        await done(key, { bell: true, also: also ? { ok: Boolean(also.success), error: also.error || null } : null }); out.team++;
                    }
                }
                // The team Slack channel gets one reminder before each video meeting.
                if (slack.some(due) && await claim(`slack|${SLACK_REMINDER_MINUTES}`)) {
                    const r = await Slack.post(Slack.message(event, at, 'reminder')).catch(e => ({ ok: false, error: e.message }));
                    if (!r.ok) console.error('[Slack] reminder not posted:', r.error);
                    await done(`slack|${SLACK_REMINDER_MINUTES}`, r); out.slack = (out.slack || 0) + 1;
                }
                const clientDue = client.filter(due);
                if (clientDue.length) {
                    const n = Math.min(...clientDue), key = `client|${n}`;
                    if (await claim(key)) {
                        const channels = event.clientChannels?.length ? event.clientChannels : ['email'], by = (await teamMembers('*')).find(m => m.name === event.created_by) || { name: event.created_by };
                        // Nobody is signed in when the timer runs. The person who turned reminders on was checked when they saved; opt-outs and limits are checked again here.
                        const results = await this.notify({ ...event, date }, { kind: 'reminder', channels, sender: by, minutes: n, user: { name: by.name || 'HushHawk', permissions: ['/follow-ups'] } }).then(r => { event.sends = [...(event.sends || []), ...r].slice(-40); db.persist(); return r; });
                        await done(key, results); out.client++;
                    }
                }
            }
        }
        return out;
    }
}
