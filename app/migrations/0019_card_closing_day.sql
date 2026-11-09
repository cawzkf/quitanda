ALTER TABLE cards ADD COLUMN closing_day INTEGER CHECK(closing_day IS NULL OR closing_day BETWEEN 1 AND 31);
