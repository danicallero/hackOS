# Planning emails and posts (H52, #1420)

The model and the permissions are in [Campaigns](../campaigns.md), and what the calendar does with this in
[Campaigns on the web](./web.md).

## The planned day

`campaign_deliveries.planned_on` is the day somebody wants an email or a post to go out, as a date on the event's
clock. It **sends nothing**: only a [schedule](./email-schedule.md) or a [publication](./social-posts.md) does. That is
why changing it keeps the revision and the approval, and why approving does not ask for it.

`PUT /api/campaigns/:id/deliveries/:deliveryId/plan` sets it, or removes it with null, for `campaigns:write`. It is
audited as `planned`. A delivery in a template, or one that is canceled, scheduled or already out, refuses it, because then
its day is another. Copies do not keep the day of the original: they take the `plannedOn` of the request, if any.

## One email or post, one container

A campaign holds files, and every delivery belongs to one. `POST /api/campaigns/deliveries` creates both in one
transaction, with the same name, so whoever creates an email does not have to know that a campaign exists. It takes a kind
and a name and, optionally, `plannedOn`, `startFrom`, `copyFrom` or `isTemplate`. The older
`POST /api/campaigns/:id/deliveries` still adds one to a campaign there is.

Copying a template that has several deliveries keeps them together, to share their files, and starts each name
with the one of the copy, because in the calendar and the list they appear on their own.

## Everything in one list

`GET /api/campaigns/deliveries` lists what has a day, a real time first and the planned day otherwise.
`dated=false` lists what has neither and `dated=any` everything. `q` keeps what has all its words in the name. `archived` and `template` choose which campaigns it
reads. `GET /api/campaigns/pieces` does the same for designs: those of templates or, with `template=false`, the rest.

`GET /api/campaigns/email-starts/place_reminder/preview` draws the place reminder without creating it.
