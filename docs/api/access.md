# API: authorization

Who may call each route, and which edition it acts on. Part of the [API reference](README.md).

## Capabilities (H8)

A capability is a string such as `queue:operate`, listed in
[`packages/shared/src/capabilities.ts`](../../packages/shared/src/capabilities.ts). `*` (`ADMIN_ALL`)
passes every check. Routes ask for capabilities with `requireCapability` or `requireAnyCapability`
(`lib/capabilities.ts`), never for a role: "judge" or "sponsor" is only a name for people to read
([invariant 10](../product/rules.md)). So a change of permissions applies at once, without installing
anything (H55).

A role allows, denies or inherits each capability, and the highest role that decides wins
(`user_effective_capabilities`). Only active accounts have any.

- **One read per request (#714).** The authorization context reads the capabilities once and every guard
  uses that result.
- **Inside a transaction** create another context with its client, so the permission and the change see
  the same data.
- **A new capability** also needs its title in the three languages (`capabilityDescription*`) and its
  section in `apps/web/src/lib/capability-presentation.ts`. The key never reaches the screen.

## Policy of a route

Every route declares a `RouteAccessPolicy` (`lib/route-policy.ts`), checked when it is registered.
[`route-policy.md`](route-policy.md) lists them all.

| Kind | Who gets in |
|---|---|
| `public` | Anyone. It is an explicit exception with a category, never the default |
| `token` | Whoever has a token with one purpose: an invitation, a confirmation, a Wallet pass |
| `authenticated` | Any signed-in account. The handler limits it to their own data |
| `capability` | Whoever has one, all (`allOf`) or any (`anyOf`) of those named |
| `contextual` | Whoever has a relation with the thing, such as the company they represent. The guard loads the thing itself and never trusts a parent id from the request |

## Edition scope

One installation holds several [editions](../features/editions.md). Accounts, profiles, preferences, role
definitions and catalogs are global. Event data belongs to an edition through `event_key`, its own or its
parent's.

**Which one.** The client sends `X-Edition: <event_key>`; without it, the current one. `lib/edition.ts`
checks it:

| Edition | Who can view it |
|---|---|
| Current | Everybody |
| Another published one | Whoever took part in it, and the superadmin. Without a session, only its public content |
| Draft | The superadmin |

`db/pool.ts` then sets `hackos.edition` on the statements of the request, and `current_edition()` reads it
in SQL. New rows take it by default. Lists filter by it, and routes that take an id use the edition of the
row. Cache keys include it.

**Capabilities** come from the roles of the viewed edition and from the global ones (`event_key` null).

**A closed edition is read-only.** Only capabilities marked `read` in `CAPABILITY_ACCESS` stay, and every
write answers `409 edition_closed`, except for the superadmin. A route changes that with its `edition`:

| `edition` | Use |
|---|---|
| `global` | Data without an edition: account, preferences, devices, catalogs, the editions themselves |
| `current` | Settings of the current edition and role definitions. Refused while another one is viewed |
| `self-service` | What a participant does for themselves after the event, such as issuing their certificate |

Triggers on the edition tables (`HKE01`) refuse the write too, in case a route forgets. Closing an edition
and deleting an account use `withClosedEditionWrites` to pass them.

## Verified email (H1-H3)

An account may sign in without verifying its email. A shared guard then answers 403
`email_not_verified` to its `authenticated`, `capability` and `contextual` writes.

- `emailVerification: "none"` lets a route through: account settings, drafts, uploads.
- `emailVerification: "target"` is for `token` routes: the service checks the account of the token inside
  its transaction.
