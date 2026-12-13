# Sponsor planning on the web (H73)

The enterprise detail page's **Summary** tab gives a sponsor representative a
company-scoped view of its challenges and merchandising. It links each
challenge to its editor, shows a gap when the description, criteria or prizes
are missing, and lists the company's merch rows. Empty sections link to the
existing Challenges and Merchandising workspaces so the representative can
continue there.

The summary appears for sponsor managers and representatives. Representatives
load challenges through `GET /api/challenges/mine` and merch through
`GET /api/sponsor-merch`; the API limits each response to companies linked to
the caller, and the enterprise page scopes the result to the company being
viewed. Managers use the all-company challenge and merch endpoints, with the
same company filter in the summary. Accounts without sponsor access do not see
the planning tab.

Activities are not part of this summary until slots own activities (H68-H70).
The summary sections share a compact presentation so an activity section can
be added alongside challenges and merch when that data is available.
