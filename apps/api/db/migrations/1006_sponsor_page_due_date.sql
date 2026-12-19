-- DELTA(H71, H73): the organisation's deadline for each sponsor planning page
-- (challenges, merchandising, schedule), shown beside its instructions and in
-- each company's pending list. A calendar day in the event's time zone.
ALTER TABLE public.sponsor_page_instructions ADD COLUMN due_on date;
