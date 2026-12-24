-- Marks every hand-made change to a word, not only the two verdicts that 0001 knew about. A word
-- that a person added, or respelled, looked like the seed's own, and the next seed took it back.
--
-- `reviewed_at` alone says that a person decided. `source` said the same thing a second time.
UPDATE word SET reviewed_at = now()
WHERE reviewed_at IS NULL AND (source = 'reviewer' OR status = 'rejected');

CREATE OR REPLACE FUNCTION wordlex_word_reviewed() RETURNS trigger
	LANGUAGE plpgsql
	AS $$
	BEGIN
		IF current_setting('wordlex.seeding', true) = 'on' THEN
			RETURN NEW;
		END IF;
		IF TG_OP = 'INSERT'
			OR (NEW.language, NEW.length, NEW.word, NEW.display)
				IS DISTINCT FROM (OLD.language, OLD.length, OLD.word, OLD.display)
			OR (NEW.status, NEW.in_answer_pool, NEW.review_note)
				IS DISTINCT FROM (OLD.status, OLD.in_answer_pool, OLD.review_note)
		THEN
			NEW.reviewed_at := now();
		END IF;
		RETURN NEW;
	END;
	$$;

DROP TRIGGER word_reviewed ON word;

CREATE TRIGGER word_reviewed
	BEFORE INSERT OR UPDATE ON word
	FOR EACH ROW
	EXECUTE FUNCTION wordlex_word_reviewed();

ALTER TABLE word DROP COLUMN source;

DROP TYPE word_source;

-- The seed writes to every unreviewed word, and a rejected one that went back into the Answer Pool
-- would break `word_rejected_is_not_answerable` and stop the whole seed.
ALTER TABLE word ADD CONSTRAINT word_rejected_is_reviewed
	CHECK (status <> 'rejected' OR reviewed_at IS NOT NULL);
