-- Which of our own mailboxes (or phone lines) a conversation came in on, so Communications can show one tab per mailbox.
-- Filled by the Podio sync from the item's To Email (incoming) or From Email (outgoing); older conversations fill in as the sync re-reads them.
ALTER TABLE core.conversation_desk_threads ADD COLUMN IF NOT EXISTS mailbox TEXT;
CREATE INDEX IF NOT EXISTS conversation_desk_threads_mailbox ON core.conversation_desk_threads (mailbox) WHERE mailbox IS NOT NULL;
