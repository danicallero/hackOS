# API: notifications and Live Activities

Part of the [API reference](README.md).

## notifications (H50–H53)

The in-app inbox, scheduled announcements (with translations and a
publication window), per-user notification preferences, multi-channel
delivery (email, push, Discord, in-app) driven entirely by the durable
`notification_outbox` table, and the read-only audit-trail query surface
(H53). See [`background-workers.md`](background-workers.md) for the
dispatcher's retry/backoff and dead-letter model. The notification outbox has
no BullMQ-native retry queue: its durable row state owns retry and parking;
other event-driven workers are listed separately in `background-workers.md`.

Promotional email is a preference that needs consent. `POST /api/unsubscribe`,
`POST /api/unsubscribe/undo` and the RFC 8058 `/api/unsubscribe/:token` take the
signed token of an email link instead of a session. See
[Promotional email needs consent](../features/notifications.md#promotional-email-needs-consent-h51-1420).

## live-activities (#966 · H38, H25, H26, H59, H19, H22)

The device/session registry (`PUT /api/me/live-activities/device`,
`PUT`/`DELETE /api/me/live-activities/sessions`), the read model
`GET /api/me/live-activities`, the organizer configuration
(`GET`/`PUT /api/live-activities/settings`, `event:manage`, audited; it also carries the lead, deadline and accreditation timings), the automatic notification
switch and lead (`GET`/`PUT /api/notifications/automation`, `event:manage`, audited), and the
`live-activities` worker that pushes iOS ActivityKit updates over APNs (token
auth) and Android Live Updates as data-only Expo pushes. `candidates.ts`
gates and ranks the kinds (queue, staff activity, attendee activity,
deadline, accreditation desk) for both the read endpoint and
the pushes; the queue state reuses `myQueueStatus`. The registry routes are
the caller's own delivery plumbing, so they follow the push-token posture
(authenticated, no capability, no audit row). See
[Live Activities](../features/live-activities.md).
