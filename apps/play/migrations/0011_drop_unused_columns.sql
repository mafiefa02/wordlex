-- Run this only once the app that reads neither of these is live, which is the one that came with
-- 0010. The app before it writes the three columns and reads the table.

-- The Game knows its Track and its Player. This also drops the index, the check and the foreign key
-- that named them.
ALTER TABLE unknown_word_attempt
	DROP COLUMN language,
	DROP COLUMN length,
	DROP COLUMN player_id;

-- `apps/play/src/server/Badges.ts` holds the names, beside the code that earns each Badge.
ALTER TABLE badge_award DROP CONSTRAINT badge_award_badge_badge_id_fk;
DROP INDEX badge_award_badge_idx;
DROP TABLE badge;
