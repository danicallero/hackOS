-- DELTA(H13,H14): staff moving a response to the waitlist is now an unsent
-- internal decision (`waitlist_internal`), like accepted_internal and
-- rejected_internal: nobody is notified until staff send decisions, which
-- turns it into `waitlist` and emails the applicant.
-- ADD VALUE cannot be used in the transaction that adds it, so nothing below
-- references 'waitlist_internal'.
ALTER TYPE app_response_status ADD VALUE IF NOT EXISTS 'waitlist_internal';
