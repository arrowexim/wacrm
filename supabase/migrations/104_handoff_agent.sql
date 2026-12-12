-- Handoff desk agent: tasks it makes when the WhatsApp bot hands a chat
-- to a person. Adds 'handoff_agent' to the task sources.
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_source_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_source_check CHECK (source IN ('manual', 'followup_agent', 'reorder', 'standing_order', 'stock_agent', 'complaint', 'booking', 'handoff_agent'));
