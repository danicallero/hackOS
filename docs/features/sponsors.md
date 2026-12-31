# Sponsors

Who acts for a company, what companies see of each other while they plan, and how they
invite their own people. The hours and talks are in
[sponsor planning](./sponsor-planning.md), the company page in
[the company page on the web](../web/screens.md#company-page-h73) and the routes in the
[API reference](../api/sponsors.md).

A person represents a company through a row in `sponsors`; no capability is involved.
`sponsors:manage` manages every company.

## The Company portal

`/sponsor-logistics` is where companies and the organization prepare the event. A
representative sees their own companies in every view. Staff open only the views their
capabilities give them:

| View (`?tab=`) | Staff with |
|---|---|
| `company`, `merch` | `sponsors:manage` |
| `challenges` | `sponsors:manage`, `queue:admin` or `challenges:manage` |
| `rsvp` | `logistics:stats` ([RSVPs](./catering-rsvp.md#company-members)) |
| `schedule` (Talks) | `schedule:manage` or `sponsors:manage` |

Every way in for a representative ends here, in `?tab=company`: the end of the onboarding, an invitation
link, a scanned company and the old `/enterprises` addresses. `/enterprises/:id` is the staff's page.

A representative can read their own company's page before it is revealed, because
onboarding ends there (H59). It still lists only the revealed challenges. Any other hidden
company answers 404.

The organization can ask a company to approve a post about it before it goes out. It appears among what is
pending: [approval of the company](./campaigns/social-posts.md#approval-of-the-company-2207).

## Representatives of several companies (H44, H68, H72)

A person can represent several companies in one edition, with the same rights in each.
`GET /api/enterprises/mine` returns them all.

- With one company, the portal opens it directly and the sidebar says **My company**. With
  several, it lists them and says **My companies**.
- Merchandising, Challenges and RSVP show all of them at once, grouped by company.
- Talks works for one company at a time, picked in the header. An hour held by another of
  the person's companies shows its name and switches to it when pressed.
- `?company=<id>` preselects a company in Talks and filters by it elsewhere.

## Reading other companies' plans (H71)

So that companies do not plan the same thing twice, the organization can share a page among
them. `challenges`, `merch` and `schedule` each have their own switch in
`sponsor_page_instructions`, per edition and off by default. Sponsor managers change it from
the gear in the page's header, together with its instructions in three languages and its
deadline (H73).

| Page shared | Other companies' representatives read | Never |
|---|---|---|
| Challenges | Title, description, prizes and notes, even before the reveal (`GET /api/sponsor-challenges`) | Criteria, judging panel, evaluations, queue |
| Merchandising | The rows, read-only | |
| Talks | Title, description, type and names of the speakers, of talks that have an hour (`GET /api/sponsor-activities`) | Speakers' accounts, and talks without an hour, which are drafts (H69) |

- Sharing never gives write access and never adds anything to public pages. With the switch
  off, the routes for other companies' challenges and talks answer 403 to representatives.
- `?enterpriseId=` on `/api/sponsor-activities` says which company is planning and leaves
  out only that one, so someone with several companies also sees the talks of their others.

## Challenges and merchandising sheets (H71, H72)

Both are the same sheet, `apps/web/src/components/common/sponsor-sheet/`: one row per
record, grouped by company, with a side panel for the detail. Merchandising is edited in the
cells. In challenges only the notes to the organization are, and the rest opens the full
editor.

`observations`, those notes, are private to the company and the organization, plus the other
companies while the page is shared. They are never public and can be edited after the
reveal.

## Representative invitations (H8, H43)

Representatives invite colleagues from the Members section of their company.

- Each link expires after seven days or ten uses and gives no roles. Creating another does
  not cancel the previous ones; each is withdrawn on its own.
- Representatives manage only the links of their companies. The list leaves out links with
  roles, without expiry or without a limit of uses, which belong to staff.
- Creating and withdrawing are audited.

### Representative limit (H43, H46)

Sponsor managers can set how many representatives a company has
(`enterprises.representative_limit`; empty means no limit).

- It only limits the links that a representative created. At the limit they cannot create
  links, and the ones they created stop working (409 `representative_limit_reached`).
- Links created by the organization, and members that staff add by hand, always get in.
- Using a link locks the company's row before counting, so only one person gets the last
  seat. Someone who already represents the company takes no new seat.
- Lowering the limit removes nobody.

## Role in Discord (H43)

Representatives who link their Discord account get the role of the event's server that is paired with
Sponsor, like any other role of hackOS: see [Discord](./campaigns/discord.md#roles-h43).
