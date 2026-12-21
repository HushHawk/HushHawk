/** Small helpers shared by the Calendar, Video Meetings and their form. */
export function minutesText(n) {
  if (n % 1440 === 0) return n / 1440 === 1 ? '1 day' : n / 1440 + ' days';
  if (n % 60 === 0) return n / 60 === 1 ? '1 hour' : n / 60 + ' hours';
  return n + ' minutes';
}
/** "2:05 PM" -> "14:05" for a time box; '' when it is not a time. */
export function to24(s) {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(String(s || '').trim()); if (!m) return '';
  let h = +m[1]; const ap = (m[3] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
  return String(h).padStart(2, '0') + ':' + (m[2] || '00');
}
/** "Dejon, Darren" as separate names. */
export const people = v => String(v || '').split(/\s*(?:,|;|&|\band\b)\s*/i).map(s => s.trim()).filter(Boolean);
/** One line on what the client was told: { ok, text } or null when nothing was sent. */
export function sentLine(e) {
  const list = (e && e.sends) || []; if (!list.length) return null;
  const x = list[list.length - 1], at = new Date(x.at).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const what = { new: 'Details', changed: 'New time', cancelled: 'Cancellation', reminder: 'Reminder' }[x.kind] || 'Message';
  return x.status === 'SENT' ? { ok: true, text: `${what} sent by ${x.channel} to ${x.to}, ${at}` } : { ok: false, text: `${what} not sent by ${x.channel}: ${x.error || 'unknown error'} (${at})` };
}
