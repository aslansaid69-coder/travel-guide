-- Owner/admin-taught bot knowledge and the queue of questions the bot could not answer.
CREATE TABLE IF NOT EXISTS assistant_knowledge(
  id text PRIMARY KEY,
  question text NOT NULL,
  keywords text NOT NULL DEFAULT '',
  answer_en text NOT NULL DEFAULT '',
  answer_ru text NOT NULL DEFAULT '',
  answer_kk text NOT NULL DEFAULT '',
  place_id text REFERENCES hub_catalog(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistant_knowledge_active ON assistant_knowledge(active, updated_at DESC);

CREATE TABLE IF NOT EXISTS assistant_unanswered(
  id text PRIMARY KEY,
  question text NOT NULL,
  normalized text NOT NULL,
  language text NOT NULL DEFAULT 'en',
  conversation_id text,
  asked_count int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','dismissed')),
  knowledge_id text REFERENCES assistant_knowledge(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_asked_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS assistant_unanswered_open ON assistant_unanswered(normalized) WHERE status='open';
CREATE INDEX IF NOT EXISTS assistant_unanswered_status ON assistant_unanswered(status, last_asked_at DESC);
