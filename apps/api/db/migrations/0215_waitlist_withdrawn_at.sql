-- DELTA(H12,H27): leaving the waitlist ends in `declined`, the same state as
-- giving up an offered place. `waitlist_withdrawn_at` records that the exit
-- came from the waitlist, so staff and statistics can tell someone who never
-- had a place from someone who had one and declined it. It equals
-- `declined_at` only while that decline is the waitlist exit; a later decline
-- of a place offered afterwards moves `declined_at` on.
ALTER TABLE application_responses
  ADD COLUMN waitlist_withdrawn_at timestamptz;

COMMENT ON COLUMN application_responses.waitlist_withdrawn_at IS
  'H12: when the applicant left the waitlist without ever being offered a place.';

-- Existing exits are recoverable from the audit trail.
UPDATE application_responses r
   SET waitlist_withdrawn_at = r.declined_at
 WHERE r.status = 'declined'
   AND r.declined_at IS NOT NULL
   AND EXISTS (
     SELECT 1 FROM audit_log al
      WHERE al.entity_type = 'application_response'
        AND al.entity_id = r.id::text
        AND al.action = 'waitlist_withdrawn'
   );
