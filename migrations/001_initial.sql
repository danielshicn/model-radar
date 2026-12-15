CREATE TABLE batches (
  id TEXT PRIMARY KEY,
  site TEXT NOT NULL CHECK (site IN ('huanchangai', 'yseeai')),
  started_at TEXT NOT NULL,
  finished_at TEXT,
  full_run INTEGER NOT NULL CHECK (full_run IN (0, 1))
) STRICT;

CREATE TABLE batch_sources (
  batch_id TEXT NOT NULL REFERENCES batches(id),
  source TEXT NOT NULL CHECK (source IN ('catalog', 'discount')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'ready', 'failed')),
  observed_at TEXT,
  path TEXT,
  digest TEXT,
  coverage TEXT CHECK (coverage IN ('complete', 'partial')),
  reason TEXT,
  PRIMARY KEY (batch_id, source),
  CHECK ((status = 'ready') = (path IS NOT NULL AND digest IS NOT NULL AND coverage IS NOT NULL)),
  CHECK ((status = 'pending') = (observed_at IS NULL))
) STRICT;

CREATE TABLE ingest_runs (
  id INTEGER PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES batches(id),
  input_version TEXT NOT NULL,
  transform_version TEXT NOT NULL,
  output_version TEXT NOT NULL,
  registry_version TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('ingest', 'preview', 'replay')),
  started_at TEXT NOT NULL,
  finished_at TEXT
) STRICT;

CREATE TABLE imports (
  id INTEGER PRIMARY KEY,
  run_id INTEGER NOT NULL REFERENCES ingest_runs(id),
  batch_id TEXT NOT NULL,
  source TEXT NOT NULL,
  digest TEXT NOT NULL,
  input_version TEXT NOT NULL,
  transform_version TEXT NOT NULL,
  output_version TEXT NOT NULL,
  UNIQUE (batch_id, source, digest, input_version, transform_version, output_version),
  FOREIGN KEY (batch_id, source) REFERENCES batch_sources(batch_id, source)
) STRICT;

CREATE TABLE run_sources (
  run_id INTEGER NOT NULL REFERENCES ingest_runs(id),
  source TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('skipped', 'failed', 'committed', 'duplicate', 'preview')),
  import_id INTEGER REFERENCES imports(id),
  reason TEXT,
  issues TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (run_id, source)
) STRICT;

CREATE TABLE models (
  site TEXT NOT NULL,
  model_code TEXT NOT NULL,
  data TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  batch_id TEXT NOT NULL REFERENCES batches(id),
  confirmed_at TEXT NOT NULL,
  missing_since TEXT,
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  PRIMARY KEY (site, model_code)
) STRICT;

CREATE TABLE quotes (
  site TEXT NOT NULL,
  source TEXT NOT NULL,
  model_code TEXT NOT NULL,
  quote_key TEXT NOT NULL,
  pointer TEXT NOT NULL,
  data TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  batch_id TEXT NOT NULL REFERENCES batches(id),
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  PRIMARY KEY (site, source, model_code, quote_key)
) STRICT;

CREATE TABLE quote_history (
  id INTEGER PRIMARY KEY,
  import_id INTEGER NOT NULL REFERENCES imports(id),
  site TEXT NOT NULL,
  source TEXT NOT NULL,
  model_code TEXT NOT NULL,
  quote_key TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  pointer TEXT NOT NULL,
  data TEXT NOT NULL,
  active INTEGER NOT NULL CHECK (active IN (0, 1)),
  FOREIGN KEY (site, source, model_code, quote_key) REFERENCES quotes(site, source, model_code, quote_key)
) STRICT;
CREATE INDEX quote_history_by_quote ON quote_history(site, source, model_code, quote_key, observed_at);

CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  import_id INTEGER NOT NULL REFERENCES imports(id),
  entity TEXT NOT NULL CHECK (entity IN ('model', 'quote')),
  model_code TEXT NOT NULL,
  quote_key TEXT,
  change TEXT NOT NULL CHECK (change IN ('added', 'changed', 'removed', 'restored')),
  origin TEXT NOT NULL CHECK (origin IN ('observation', 'correction'))
) STRICT;

CREATE TABLE source_state (
  site TEXT NOT NULL,
  source TEXT NOT NULL,
  last_attempt_at TEXT NOT NULL,
  last_attempt_batch TEXT NOT NULL REFERENCES batches(id),
  status TEXT NOT NULL,
  last_success_at TEXT,
  complete_at TEXT,
  complete_batch TEXT REFERENCES batches(id),
  login_required INTEGER NOT NULL DEFAULT 0 CHECK (login_required IN (0, 1)),
  PRIMARY KEY (site, source)
) STRICT;

CREATE TABLE site_state (
  site TEXT PRIMARY KEY,
  observed_at TEXT NOT NULL,
  batch_id TEXT NOT NULL REFERENCES batches(id),
  active INTEGER NOT NULL CHECK (active IN (0, 1))
) STRICT;
