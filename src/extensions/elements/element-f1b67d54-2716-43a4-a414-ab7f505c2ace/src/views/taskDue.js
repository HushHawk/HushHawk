// Day (local midnight, ms) a task is due, or null.
// The API's `dueDate` can be a date ("12/10/2026") or only a time ("05:00 PM", "Today 5:00 PM");
// time-only values mean the day the task was created. `dueOn` (ISO date) wins when the server sends it.
export function taskDueDay(task) {
  const sod = v => { const x = new Date(v); x.setHours(0, 0, 0, 0); return x.getTime(); };
  if (task.dueOn) return sod(task.dueOn + 'T00:00:00');
  const raw = String(task.dueDate || '').trim();
  if (!raw) return null;
  const d = new Date(raw);
  if (!isNaN(d)) return sod(d);
  return /today|^\d{1,2}:\d{2}/i.test(raw) && task.created_at ? sod(task.created_at) : null;
}
