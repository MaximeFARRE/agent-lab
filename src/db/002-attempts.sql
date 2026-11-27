CREATE TABLE attempts_v2 (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  FOREIGN KEY (run_id, step_id) REFERENCES steps(run_id, id)
) STRICT;
INSERT INTO attempts_v2 SELECT id, run_id, step_id FROM attempts;
CREATE TABLE events_v2 (
  sequence INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  run_id TEXT NOT NULL REFERENCES runs(id),
  step_id TEXT,
  attempt_id TEXT REFERENCES attempts_v2(id),
  time TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('pi','lab')),
  source_sequence INTEGER,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  FOREIGN KEY (run_id, step_id) REFERENCES steps(run_id, id)
) STRICT;
INSERT INTO events_v2 SELECT * FROM events;
DROP TABLE events;
DROP TABLE attempts;
ALTER TABLE attempts_v2 RENAME TO attempts;
ALTER TABLE events_v2 RENAME TO events;
CREATE INDEX events_by_run ON events (run_id, sequence);
