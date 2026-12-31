-- H55, #1420: the day somebody means an email or a post to go out, on the event's clock. It is only
-- a plan: nothing goes out because of it, so an approval does not depend on it.
ALTER TABLE public.campaign_deliveries ADD COLUMN planned_on date;
