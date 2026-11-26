CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running','cancelling','succeeded','failed','cancelled','interrupted')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  error TEXT,
  definition TEXT NOT NULL,
  instructions TEXT NOT NULL,
  revision TEXT,
  fingerprint TEXT NOT NULL,
  model TEXT NOT NULL,
  harness TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX one_active_run ON runs ((1)) WHERE status IN ('running', 'cancelling');
CREATE INDEX runs_by_date ON runs (started_at DESC, id DESC);

CREATE TABLE steps (
  run_id TEXT NOT NULL REFERENCES runs(id),
  id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','running','succeeded','failed','cancelled','interrupted')),
  started_at TEXT,
  finished_at TEXT,
  PRIMARY KEY (run_id, id)
) STRICT;

CREATE TABLE attempts (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  UNIQUE (run_id, step_id),
  FOREIGN KEY (run_id, step_id) REFERENCES steps(run_id, id)
) STRICT;

CREATE TABLE events (
  sequence INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  run_id TEXT NOT NULL REFERENCES runs(id),
  step_id TEXT,
  attempt_id TEXT REFERENCES attempts(id),
  time TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('pi','lab')),
  source_sequence INTEGER,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  FOREIGN KEY (run_id, step_id) REFERENCES steps(run_id, id)
) STRICT;

CREATE INDEX events_by_run ON events (run_id, sequence);
