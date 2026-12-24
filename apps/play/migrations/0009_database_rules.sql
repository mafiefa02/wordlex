-- Rules that only the code kept until now.

-- The twelve Tracks of packages/domain/src/track.ts. The rollover issues a Daily for every Track that
-- `word` knows, so one mistyped language would become a thirteenth Track.
ALTER TABLE word ADD CONSTRAINT word_track_exists
	CHECK (language IN ('en', 'id', 'su', 'jv') AND length IN (5, 6, 7));
ALTER TABLE daily ADD CONSTRAINT daily_track_exists
	CHECK (language IN ('en', 'id', 'su', 'jv') AND length IN (5, 6, 7));

-- A word is the Answer at most once per Rotation (ADR 0019). It also finds the Dailies of a word,
-- which is what the index it replaces was for.
ALTER TABLE daily ADD CONSTRAINT daily_word_once_per_rotation
	UNIQUE (language, length, word, rotation);
DROP INDEX daily_track_word_idx;

-- The same picker as in 0000, with one difference: two days issued at once cannot see each other's
-- word. The insert can find its word taken, and then the loop picks again.
CREATE OR REPLACE FUNCTION wordlex_issue_daily(p_language text, p_length int, p_day date)
	RETURNS SETOF daily
	LANGUAGE plpgsql
	AS $$
	DECLARE
		current_rotation int;
		neighbours text[];
		chosen text;
	BEGIN
		-- The common case: ADR 0019's read path calls this before every read.
		IF EXISTS (
			SELECT 1 FROM daily d
			WHERE d.language = p_language AND d.length = p_length AND d.day = p_day
		) THEN
			RETURN;
		END IF;

		-- The Answers on the days either side. A new Rotation makes the whole
		-- pool eligible again, including yesterday's word, and a refilled hole
		-- has a neighbour on both sides.
		neighbours := ARRAY(
			SELECT d.word FROM daily d
			WHERE d.language = p_language AND d.length = p_length
				AND d.day IN (p_day - 1, p_day + 1)
		);

		-- Which Rotation this day belongs to: the one its nearest earlier
		-- neighbour is on. Taking the Track's highest instead would put a refilled
		-- hole on the next Rotation while the days either side of it are still on
		-- the previous one.
		current_rotation := coalesce(
			(
				SELECT d.rotation FROM daily d
				WHERE d.language = p_language AND d.length = p_length AND d.day <= p_day
				ORDER BY d.day DESC
				LIMIT 1
			),
			1
		);

		-- Ends when the day has its Daily, whoever issued it, or when the pool is
		-- empty. While it is not, some Rotation has a word free.
		LOOP
			chosen := NULL;
			SELECT w.word INTO chosen
			FROM word w
			WHERE w.language = p_language
				AND w.length = p_length
				AND w.in_answer_pool
				AND w.status = 'active'
				AND NOT EXISTS (
					SELECT 1 FROM daily d
					WHERE d.language = p_language AND d.length = p_length
						AND d.rotation = current_rotation AND d.word = w.word
				)
			ORDER BY (w.word = ANY(neighbours)), random()
			LIMIT 1;

			IF chosen IS NULL THEN
				-- Nothing answerable at all is a broken seed rather than a used-up
				-- Rotation, and it is the only case where a Track gets no Daily. It is
				-- asked here because the pool can empty while the insert below waits.
				IF NOT EXISTS (
					SELECT 1 FROM word w
					WHERE w.language = p_language AND w.length = p_length
						AND w.in_answer_pool AND w.status = 'active'
				) THEN
					RETURN;
				END IF;
				-- This Rotation has used the whole pool, so the next one starts.
				current_rotation := current_rotation + 1;
				CONTINUE;
			END IF;

			RETURN QUERY
			INSERT INTO daily (language, length, day, word, rotation)
			VALUES (p_language, p_length, p_day, chosen, current_rotation)
			ON CONFLICT DO NOTHING
			RETURNING *;
			EXIT WHEN FOUND OR EXISTS (
				SELECT 1 FROM daily d
				WHERE d.language = p_language AND d.length = p_length AND d.day = p_day
			);
		END LOOP;
	END;
	$$;

-- A key is a uuid, and as text one uuid could be written in two ways.
ALTER TABLE game ALTER COLUMN idempotency_key TYPE uuid USING idempotency_key::uuid;
ALTER TABLE guess ALTER COLUMN idempotency_key TYPE uuid USING idempotency_key::uuid;

-- `game_daily_idempotency_key` starts with the same column.
DROP INDEX game_daily_idx;
