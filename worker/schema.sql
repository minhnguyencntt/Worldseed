-- Same table as game/frontend/server/suggestionsStore.ts (the local SQLite used by the dev server).
CREATE TABLE IF NOT EXISTS suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  screen TEXT NOT NULL DEFAULT '',
  room_id TEXT NOT NULL,
  object_id TEXT NOT NULL,
  action TEXT NOT NULL,
  prompt TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS suggestions_room_object_time
  ON suggestions (room_id, object_id, created_at DESC, id DESC);
