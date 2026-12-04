-- Step 6 (Dec 2026): bookings whose payment window passed become 'expired' (not 'cancelled'),
-- and the webhook log keeps what each provider event did.
ALTER TABLE tour_bookings DROP CONSTRAINT IF EXISTS tour_bookings_status_check;
ALTER TABLE tour_bookings ADD CONSTRAINT tour_bookings_status_check
  CHECK (status IN ('pending','paid','confirmed','completed','cancelled','refunded','expired'));

ALTER TABLE payment_events ADD COLUMN IF NOT EXISTS outcome text;
ALTER TABLE payment_events ADD COLUMN IF NOT EXISTS amount_minor bigint;
ALTER TABLE payment_events ADD COLUMN IF NOT EXISTS currency text;
CREATE INDEX IF NOT EXISTS payment_events_received ON payment_events(received_at DESC);
