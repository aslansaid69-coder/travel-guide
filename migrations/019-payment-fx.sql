-- PayPal cannot charge in tenge: the charge is converted. Keep the booking-currency amount next to it
-- so the booking's paid/refunded totals stay in tenge.
ALTER TABLE tour_payments ADD COLUMN IF NOT EXISTS booking_amount_minor bigint;
ALTER TABLE tour_payments ADD COLUMN IF NOT EXISTS note text;
