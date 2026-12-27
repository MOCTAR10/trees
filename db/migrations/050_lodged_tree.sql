-- A tree lodged in another one (« encroué ») may be felled under the minimum diameter
-- (loi 016/01 art. 125): the agent says so when recording the felling.
ALTER TABLE tree_registry ADD COLUMN IF NOT EXISTS lodged BOOLEAN NOT NULL DEFAULT FALSE;
