CREATE TABLE runs_v4 (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running','cancelling','awaiting_approval','succeeded','failed','cancelled','interrupted')),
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

INSERT INTO runs_v4 SELECT * FROM runs;

CREATE TABLE steps_v4 (
  run_id TEXT NOT NULL REFERENCES runs_v4(id),
  id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','running','succeeded','failed','cancelled','interrupted')),
  started_at TEXT,
  finished_at TEXT,
  PRIMARY KEY (run_id, id)
) STRICT;

INSERT INTO steps_v4 SELECT * FROM steps;

CREATE TABLE attempts_v4 (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  step_id TEXT NOT NULL,
  FOREIGN KEY (run_id, step_id) REFERENCES steps_v4(run_id, id)
) STRICT;

INSERT INTO attempts_v4 SELECT * FROM attempts;

CREATE TABLE events_v4 (
  sequence INTEGER PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  run_id TEXT NOT NULL REFERENCES runs_v4(id),
  step_id TEXT,
  attempt_id TEXT REFERENCES attempts_v4(id),
  time TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('pi','lab')),
  source_sequence INTEGER,
  type TEXT NOT NULL,
  payload TEXT NOT NULL,
  FOREIGN KEY (run_id, step_id) REFERENCES steps_v4(run_id, id)
) STRICT;

INSERT INTO events_v4 SELECT * FROM events;

CREATE TABLE run_metrics_v4 (
  run_id TEXT PRIMARY KEY REFERENCES runs_v4(id),
  input_tokens INTEGER,
  output_tokens INTEGER,
  cache_read_tokens INTEGER,
  cache_write_tokens INTEGER,
  total_tokens INTEGER,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  stop_requested INTEGER NOT NULL DEFAULT 0
) STRICT;

INSERT INTO run_metrics_v4 SELECT * FROM run_metrics;

DROP TABLE run_metrics;
DROP TABLE events;
DROP TABLE attempts;
DROP TABLE steps;
DROP TABLE runs;

ALTER TABLE runs_v4 RENAME TO runs;
ALTER TABLE steps_v4 RENAME TO steps;
ALTER TABLE attempts_v4 RENAME TO attempts;
ALTER TABLE events_v4 RENAME TO events;
ALTER TABLE run_metrics_v4 RENAME TO run_metrics;

CREATE UNIQUE INDEX one_active_run ON runs ((1)) WHERE status IN ('running', 'cancelling');
CREATE INDEX runs_by_date ON runs (started_at DESC, id DESC);
CREATE INDEX events_by_run ON events (run_id, sequence);
CREATE INDEX events_by_run_type ON events (run_id, type);

CREATE TABLE approvals (
  run_id TEXT PRIMARY KEY REFERENCES runs(id),
  project_id TEXT NOT NULL,
  project_path TEXT NOT NULL,
  target_file TEXT NOT NULL,
  base_sha256 TEXT NOT NULL,
  proposed_path TEXT NOT NULL,
  proposed_sha256 TEXT NOT NULL,
  diff TEXT NOT NULL,
  decision TEXT CHECK (decision IN ('approved', 'rejected')),
  decided_at TEXT
) STRICT;
