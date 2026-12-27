-- H43, H44 (#2046): a challenge belongs to a company, not to one of its representatives.
-- DELTA(H44) vs plan/schema-boceto.dbml: `challenges.enterprise_id` replaces `challenges.author`,
-- which needed a representative with no person behind it for a company that had none.
-- The previous release still reads and writes `author`. Until that column is dropped, a trigger
-- fills whichever of the two is missing.

-- Give up instead of queueing requests behind a long transaction; the deploy can be repeated.
SET LOCAL lock_timeout = '10s';
LOCK TABLE public.sponsors IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE public.challenges IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.challenges ADD COLUMN enterprise_id integer;

-- `author` always points to a row with no person, so that removing a representative never has to
-- look at challenges.
INSERT INTO public.sponsors (enterprise_id, user_id)
SELECT DISTINCT s.enterprise_id, NULL::integer
  FROM public.challenges c JOIN public.sponsors s ON s.id = c.author
 WHERE NOT EXISTS (
   SELECT 1 FROM public.sponsors empty
    WHERE empty.enterprise_id = s.enterprise_id AND empty.user_id IS NULL);

-- Challenges of closed editions too, and without changing `updated_at`.
ALTER TABLE public.challenges DISABLE TRIGGER USER;
UPDATE public.challenges c
   SET enterprise_id = s.enterprise_id,
       author = (SELECT min(empty.id) FROM public.sponsors empty
                  WHERE empty.enterprise_id = s.enterprise_id AND empty.user_id IS NULL)
  FROM public.sponsors s
 WHERE s.id = c.author;
ALTER TABLE public.challenges ENABLE TRIGGER USER;

ALTER TABLE public.challenges
  ALTER COLUMN enterprise_id SET NOT NULL,
  ADD CONSTRAINT challenges_enterprise_id_fkey
    FOREIGN KEY (enterprise_id) REFERENCES public.enterprises (id);
CREATE INDEX challenges_enterprise ON public.challenges (enterprise_id);

COMMENT ON COLUMN public.challenges.enterprise_id IS 'H43: the company the challenge belongs to.';
COMMENT ON COLUMN public.challenges.author IS 'Unused: kept for the previous release. The company is in enterprise_id.';

CREATE FUNCTION public.challenge_author_sync() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.enterprise_id IS NULL THEN
    SELECT enterprise_id INTO NEW.enterprise_id FROM public.sponsors WHERE id = NEW.author;
  END IF;
  IF NEW.enterprise_id IS NULL THEN RETURN NEW; END IF;
  SELECT id INTO NEW.author FROM public.sponsors
   WHERE enterprise_id = NEW.enterprise_id AND user_id IS NULL
   ORDER BY id LIMIT 1;
  IF NEW.author IS NULL THEN
    INSERT INTO public.sponsors (enterprise_id, user_id) VALUES (NEW.enterprise_id, NULL)
    RETURNING id INTO NEW.author;
  END IF;
  RETURN NEW;
END $$;
-- Triggers run in name order: this one has to come before `challenges_edition_inherit`.
CREATE TRIGGER challenges_author_sync BEFORE INSERT ON public.challenges
  FOR EACH ROW EXECUTE FUNCTION public.challenge_author_sync();

-- The previous release only deletes a review fixture if it knows its row in `sponsors`.
CREATE FUNCTION public.review_fixture_sponsor_sync() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.sponsor_id IS NULL AND NEW.enterprise_id IS NOT NULL THEN
    SELECT min(id) INTO NEW.sponsor_id FROM public.sponsors
     WHERE enterprise_id = NEW.enterprise_id AND user_id IS NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER review_fixture_queues_sponsor_sync BEFORE INSERT ON public.review_fixture_queues
  FOR EACH ROW EXECUTE FUNCTION public.review_fixture_sponsor_sync();

DROP TRIGGER challenges_edition_inherit ON public.challenges;
DROP FUNCTION public.challenge_inherit_edition();
CREATE TRIGGER challenges_edition_inherit BEFORE INSERT ON public.challenges
  FOR EACH ROW EXECUTE FUNCTION public.edition_inherit_from_parent('enterprises', 'enterprise_id');

CREATE OR REPLACE FUNCTION public.challenge_default_queue_group() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  new_group integer;
BEGIN
  INSERT INTO queue_groups (enterprise_id, display_name, event_key)
  VALUES (NEW.enterprise_id, NEW.title, NEW.event_key)
  RETURNING id INTO new_group;

  INSERT INTO queue_group_challenges (queue_group_id, challenge_id)
  VALUES (new_group, NEW.id);

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.queue_group_enterprise_guard() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  target_group integer;
  offender integer;
BEGIN
  IF TG_TABLE_NAME = 'queue_groups' THEN
    target_group := NEW.id;
  ELSE
    target_group := NEW.queue_group_id;
  END IF;

  SELECT qgc.challenge_id INTO offender
    FROM queue_group_challenges qgc
    JOIN queue_groups qg ON qg.id = qgc.queue_group_id
    JOIN challenges c ON c.id = qgc.challenge_id
   WHERE qgc.queue_group_id = target_group
     AND c.enterprise_id <> qg.enterprise_id
   LIMIT 1;

  IF offender IS NOT NULL THEN
    RAISE EXCEPTION
      'queue_group % cannot contain challenge %: it belongs to a different enterprise',
      target_group, offender
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NULL;
END;
$$;
