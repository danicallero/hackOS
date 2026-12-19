-- DELTA(H7, H52): remember each RSVP reminder independently of the answer.
CREATE TABLE activity_rsvp_reminders (
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  activity_id integer NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  event_key text NOT NULL REFERENCES editions(event_key) ON UPDATE CASCADE,
  reminded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, activity_id, event_key)
);
