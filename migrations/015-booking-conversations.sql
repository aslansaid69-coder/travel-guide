CREATE TABLE IF NOT EXISTS tour_booking_messages (
  id bigserial PRIMARY KEY,
  booking_id text NOT NULL REFERENCES tour_bookings(id) ON DELETE CASCADE,
  author_id text NOT NULL,
  author_kind text NOT NULL CHECK (author_kind IN ('client','team')),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  client_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(booking_id,author_id,client_id)
);
CREATE INDEX IF NOT EXISTS tour_booking_messages_thread ON tour_booking_messages(booking_id,id DESC);
