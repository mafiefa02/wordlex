-- An Unknown Word belongs to the Game it was typed in, and the Game knows the Track and the Player.
-- The copy of the Player went stale at sign-in, and one person then counted as two (ADR 0009).
--
-- The copied columns stay until 0011, because the app that runs while this is applied still writes
-- them. Each statement below works for that app and for the next one.

-- Rows from before 0002 name no Game. There should be none left, and this stops if there are.
ALTER TABLE unknown_word_attempt ALTER COLUMN game_id SET NOT NULL;

-- One Game, once before its Player signed in and once after.
DELETE FROM unknown_word_attempt later USING unknown_word_attempt earlier
WHERE later.game_id = earlier.game_id AND later.word = earlier.word
	AND (later.created_at, later.id) > (earlier.created_at, earlier.id);

-- Dropping `id` drops the old primary key with it.
ALTER TABLE unknown_word_attempt DROP COLUMN id;
ALTER TABLE unknown_word_attempt ADD PRIMARY KEY (game_id, word);
DROP INDEX unknown_word_attempt_game_idx, unknown_word_attempt_game_key, unknown_word_attempt_player_key;

ALTER TABLE unknown_word_attempt
	ALTER COLUMN language DROP NOT NULL,
	ALTER COLUMN length DROP NOT NULL;
