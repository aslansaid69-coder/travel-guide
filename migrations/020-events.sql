-- Events that update themselves: one row per event, archived when over, deleted 30 days later.
CREATE TABLE IF NOT EXISTS events (
  id text PRIMARY KEY,
  source text NOT NULL DEFAULT 'manual',            -- manual | csv | sxodim | feed:<id>
  source_url text,
  title text NOT NULL,
  title_ru text,
  description text NOT NULL DEFAULT '',
  description_ru text,
  category text NOT NULL DEFAULT 'Local events',
  place text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  date_only boolean NOT NULL DEFAULT false,
  -- When the event stops being shown: ends_at, end of the Almaty day for date-only events, else starts_at.
  expires_at timestamptz NOT NULL,
  image text,
  image_alt text,
  price_text text,
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming','archived')),
  hidden boolean NOT NULL DEFAULT false,
  owner_edited boolean NOT NULL DEFAULT false,
  dedupe_key text NOT NULL,
  archived_at timestamptz,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS events_dedupe ON events(dedupe_key);
CREATE INDEX IF NOT EXISTS events_public ON events(status, hidden, expires_at, starts_at);

-- One row per scheduled job run (shown in the admin panel).
CREATE TABLE IF NOT EXISTS cron_runs (
  id bigserial PRIMARY KEY,
  job text NOT NULL,
  trigger text NOT NULL DEFAULT 'cron',
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  ok boolean,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text
);
CREATE INDEX IF NOT EXISTS cron_runs_job ON cron_runs(job, started_at DESC);
