CREATE TABLE IF NOT EXISTS offline_payment_details (
  receipt_id text PRIMARY KEY REFERENCES platform_cash(id),
  method text NOT NULL CHECK (method IN ('cash','bank-transfer')),
  reference text NOT NULL CHECK (length(reference) BETWEEN 1 AND 300),
  recorded_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
