-- Website Manager → Faculty: "Show under" (Leadership, Head of Department,
-- Incharge, Teaching Faculty, Hostel, Office). Optional: without it the
-- website groups people by the words in their Role. Safe to run again.
ALTER TABLE website_faculty ADD COLUMN IF NOT EXISTS category text;
