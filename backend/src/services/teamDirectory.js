import { pool } from '../store/pgClient.js';

/** Active team members people can be assigned to. Shared logins ("Main Admin") are left out unless that is who is signed in; '*' is everyone. */
const SHARED_LOGIN = /^(main|admin|administrator|system|hushhawk|support)\b/i;

export async function teamMembers(signedInName = '') {
    const { rows } = await pool.query(`SELECT full_name AS name, email, phone FROM core.users WHERE status = 'ACTIVE' ORDER BY created_at, user_id`);
    const people = rows.filter(r => !SHARED_LOGIN.test(r.name) || signedInName === '*' || r.name === signedInName).map(r => ({ ...r, shared: SHARED_LOGIN.test(r.name) }));
    return people.length ? people : rows;
}

/** "Dejon Smith, Darren Lee" (and "A & B", "A and B") as separate names. */
export const splitPeople = value => String(value || '').split(/\s*(?:,|;|&|\band\b)\s*/i).map(s => s.trim()).filter(Boolean);

/** Who a new follow-up goes to when nobody was chosen: the person with the fewest open ones. */
export async function nextOwner(client = pool) {
    const names = (await teamMembers()).map(m => m.name);
    if (!names.length) return null;
    const { rows } = await client.query(
        `SELECT n.name, (SELECT count(*) FROM core.tasks t WHERE t.owner_id = n.name AND NOT coalesce(t.is_completed, false))
                      + (SELECT count(*) FROM core.outreach_calls c WHERE c.assigned_to = n.name AND c.status <> 'COMPLETED') AS open
         FROM unnest($1::text[]) WITH ORDINALITY AS n(name, i) ORDER BY open, i LIMIT 1`, [names]);
    return rows[0].name;
}
