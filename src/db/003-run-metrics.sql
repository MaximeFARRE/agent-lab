CREATE INDEX IF NOT EXISTS events_by_run_type ON events (run_id, type);

UPDATE runs
SET model = 'Non utilisé', harness = 'Git déterministe'
WHERE definition LIKE '%"kind":"git"%'
  AND definition NOT LIKE '%"kind":"pi"%';

CREATE TABLE run_metrics (
  run_id TEXT PRIMARY KEY REFERENCES runs(id),
  input_tokens INTEGER,
  output_tokens INTEGER,
  cache_read_tokens INTEGER,
  cache_write_tokens INTEGER,
  total_tokens INTEGER,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  stop_requested INTEGER NOT NULL DEFAULT 0
) STRICT;

INSERT INTO run_metrics (
  run_id,
  input_tokens,
  output_tokens,
  cache_read_tokens,
  cache_write_tokens,
  total_tokens,
  attempt_count,
  stop_requested
)
SELECT
  r.id,
  (SELECT CASE WHEN COUNT(*) > 0 AND COUNT(json_extract(payload, '$.input')) = COUNT(*) THEN SUM(json_extract(payload, '$.input')) ELSE NULL END FROM events WHERE run_id = r.id AND type = 'usage.reported'),
  (SELECT CASE WHEN COUNT(*) > 0 AND COUNT(json_extract(payload, '$.output')) = COUNT(*) THEN SUM(json_extract(payload, '$.output')) ELSE NULL END FROM events WHERE run_id = r.id AND type = 'usage.reported'),
  (SELECT CASE WHEN COUNT(*) > 0 AND COUNT(json_extract(payload, '$.cacheRead')) = COUNT(*) THEN SUM(json_extract(payload, '$.cacheRead')) ELSE NULL END FROM events WHERE run_id = r.id AND type = 'usage.reported'),
  (SELECT CASE WHEN COUNT(*) > 0 AND COUNT(json_extract(payload, '$.cacheWrite')) = COUNT(*) THEN SUM(json_extract(payload, '$.cacheWrite')) ELSE NULL END FROM events WHERE run_id = r.id AND type = 'usage.reported'),
  (SELECT CASE WHEN COUNT(*) > 0 AND COUNT(json_extract(payload, '$.totalTokens')) = COUNT(*) THEN SUM(json_extract(payload, '$.totalTokens')) ELSE NULL END FROM events WHERE run_id = r.id AND type = 'usage.reported'),
  (SELECT COUNT(DISTINCT attempt_id) FROM events WHERE run_id = r.id AND type = 'agent.started'),
  EXISTS(SELECT 1 FROM events WHERE run_id = r.id AND type = 'run.cancelling')
FROM runs r;
