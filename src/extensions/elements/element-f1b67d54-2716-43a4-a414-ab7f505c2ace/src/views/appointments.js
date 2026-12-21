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
/** Day and time a new event opens with, in Eastern time: the next whole hour nobody has booked, 9 AM to 5 PM. A day the user picked is kept. */
export function nextSlot(picked, events = [], now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]));
  const today = `${p.year}-${p.month}-${p.day}`, next = +p.hour + 1;
  const taken = new Set(events.filter(e => e && e.date && e.time).map(e => e.date + ' ' + to24(e.time).slice(0, 2)));
  const free = (day, from, to) => { for (let h = from; h <= to; h++) { const hh = String(h).padStart(2, '0'); if (!taken.has(day + ' ' + hh)) return { date: day, time: hh + ':00' }; } return null; };
  if (picked && picked !== today) return free(picked, 10, 17) || { date: picked, time: '10:00' };
  const later = free(today, Math.max(next, 9), 17);
  if (later) return later;
  if (picked) return { date: today, time: String(Math.min(next, 23)).padStart(2, '0') + ':00' };
  for (let i = 1; i < 30; i++) { const day = new Date(Date.parse(today + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10), slot = free(day, 10, 17); if (slot) return slot; }
  return { date: today, time: '10:00' };
}
