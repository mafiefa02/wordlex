-- Afrikaans, and the Tracks it adds to packages/domain/src/track.ts.
--
-- `daily` before `word`, the order a request reads them in. The other way round, this and a request
-- could each hold the table that the other waits for.
ALTER TABLE daily DROP CONSTRAINT daily_track_exists;
ALTER TABLE daily ADD CONSTRAINT daily_track_exists
	CHECK (language IN ('en', 'id', 'su', 'jv', 'af') AND length IN (5, 6, 7));
ALTER TABLE word DROP CONSTRAINT word_track_exists;
ALTER TABLE word ADD CONSTRAINT word_track_exists
	CHECK (language IN ('en', 'id', 'su', 'jv', 'af') AND length IN (5, 6, 7));
