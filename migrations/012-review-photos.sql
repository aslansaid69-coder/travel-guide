-- Step 3: optional traveller photos on place reviews (Vercel Blob URLs + credit).
ALTER TABLE place_reviews ADD COLUMN IF NOT EXISTS photos jsonb NOT NULL DEFAULT '[]'::jsonb;
