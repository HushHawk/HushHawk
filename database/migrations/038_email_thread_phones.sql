-- Podio logs our own phone line on every email, and the sync stored it as the other person's number. Calling or texting that
-- person would have rung our own line, and the page joined unrelated conversations that shared it.
UPDATE core.conversation_desk_threads t SET contact_phone = NULL, updated_at = now()
WHERE t.platform_id = 'email' AND t.contact_phone IS NOT NULL
  AND regexp_replace(t.contact_phone, '\D', '', 'g') IN (
      SELECT regexp_replace(contact_phone, '\D', '', 'g') FROM core.conversation_desk_threads
      WHERE platform_id = 'email' AND contact_phone IS NOT NULL
      GROUP BY 1 HAVING count(DISTINCT lower(contact_email)) >= 3);

-- Conversations started by an email we sent were named after our own address instead of the person it went to.
UPDATE core.conversation_desk_threads SET contact_name = contact_email, updated_at = now()
WHERE platform_id = 'email' AND contact_email LIKE '%@%' AND contact_name LIKE '%@%' AND lower(contact_name) <> lower(contact_email);
