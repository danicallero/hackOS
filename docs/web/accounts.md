# Accounts, onboarding, profile and help desk

Part of the [web conventions](../../apps/web/README.md).

## Invitation onboarding (H7/H9/H10)

The claim-account form follows the active web language, including dietary
restriction options and selected labels. The form's language selector and the
top-bar switcher are one setting, saved as the new account preference. Dietary
restrictions are submitted as dictionary IDs, so changing language preserves the
selection and other entered data.

The account fields (shared with sign-up) ask for the password twice. An
email-bound invite shows its address read-only. The claim asks one
subject per step, with a progress bar: name and language, then email and password, then shirt size and dietary
answers when the invite wants them. The account is created at the end. Dietary details open only after ticking "I have restrictions";
unticked means none (#933). Signing in from a claim keeps it: the login names the
company, and "Create an account" returns to that claim instead of the public sign-up.

The next step after an invited account is created (automatic sign-in), or a spot
is confirmed (H15), is the onboarding journey below.

## Onboarding journey

`/onboarding` is the resumable, never-blocking onboarding flow; see
[`docs/onboarding-web.md`](../onboarding-web.md). The server resolves
steps and allowed decisions; web components receive `StepProps` and persist
answers through `lib/onboarding.ts`. Steps reuse:
`components/profile/personal-details.tsx` (`part` and `onSaved`),
`components/profile/wallet-section.tsx`, `components/help-desk/availability-editor.tsx`, `components/onboarding/notification-choices.tsx`.
Every step renders inside `JourneyStage` and puts its actions in `JourneyDock`
(`components/journey/`), which takes the step's own buttons only: Back and
"Remind me later" belong to the stage. A route that needs the whole window wraps its
content in an element with `data-immersive-page`.
Questions whose options need a consequence spelled out use `RadioGroup` with
`variant="card" size="lg"`; an `icon` per `RadioOption` only where it tells them apart.
Steps with one question per page (`networking-step.tsx`, `mentor-step.tsx`) are built from
`guide-page.tsx` and `hooks/use-guided-profile.ts`.

Acceptance and verification email links keep bearer tokens in URL fragments.
Their landing pages clear the fragment and require a deliberate action before
submitting a token in a request body. Confirmation and decline pages send no
referrer; email verification sends only the web origin so the browser's native
POST passes the API's Origin check. None are cached. A scanner's GET therefore
cannot confirm, decline or verify an account. Confirmation also requires the
applicant's session. Signed-out visitors are sent to My applications after
sign-in, with no email token in the return URL.

## Personal profile layout (H6/H7/H8)

`/settings/profile` is a `SettingsLayout` with `?tab=` sections: public profile,
mentoring, attendance, wallet, account and danger zone. `profile-sections.ts`
decides which tabs and parts each account gets (access, roles, helper eligibility).
Account (personal details, security, devices, roles, legal) and Wallet use two
columns when the container allows, with the first part spanning. Password changes
open a focused modal. Roles (`profile-roles.tsx`) lists every assigned role, marks
the visible one with a quiet text label, and lists effective capabilities by area
without descriptions.

## Help desk (H61–H67)

`/help-desk` shows one capability- and eligibility-based selector for My requests, Open and My assignments, matching mobile; the published requests/inbox URLs render the same workflow and retain `?tab=` deep links; the
support directory lives at `/help-desk/helpers`. The section provides helper browsing,
individual/team requests and coverage. Lists use `ListToolbar`/`FilterMenu`/`DataTable`, like Users. The
page header and sibling navigation come from `HelpDeskSectionHeader`
(`app/(app)/help-desk/section-header.tsx`), rendered by each page, not by a
layout. A helper record renders the same `PersonProfile` as the people reader,
fed by the API's `profile`. Helpers edit it in My profile → Mentoring
(`?tab=mentoring`, `settings/profile/mentoring-section.tsx`: Appear as a mentor, then the mentor
profile: sponsor challenge limit, categories, day-by-day availability); Request help is the header action of every help desk
page (`RequestHelpAction`); the
old `/help-desk/profile` route redirects there and stays reachable for accepted
mentors before confirmation. See [web help desk](../help-desk-web.md)
for routes, authorization, save ownership and validation.
