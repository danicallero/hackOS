# Onboarding (web)

The web side of the HackUDC 2027 onboarding journey. The server owns every
status and rule (`GET /api/me/onboarding`, `resolveOnboarding` in
`packages/shared/src/onboarding.ts`); the web renders one step at a time and
persists each answer. Nothing here gates event access.

## Entry

- **After creating an account** (claim-account) the person lands on
  `/verify-email?pending=1&next=/onboarding`: the verification link is sent on
  arrival, with Resend and **Do it later**, which continues into the app where
  the verification banner keeps asking. Verifying from the email lands on
  `/onboarding`. A person whose address is already verified skips the page.
- **After confirming a place** (H15) the journey is offered at once. The
  email-link landing (`/applications/confirm`) ends with "Complete your profile
  and share that you're coming" and Start, which opens `/onboarding` (through
  sign-in when needed), beside a sample of the share card (Emilia Gaivota,
  with the seagull's portrait). Reopening a consumed confirmation link requires sign-in, then returns the owner to pending onboarding or Profile and account › Wallet when complete. A declined or expired spot instead explains that it cannot be confirmed and directs the person to the organizers. Confirming from My applications redirects to
  `/onboarding?next=/my-applications/:id` when steps are open
  (`onboardingAfterConfirm`), otherwise it stays on the application.
- **Overview.** `/onboarding` without `?step=` opens "Welcome to {event}" (the
  edition's name), who the person joins as (participant, mentor, organizing team,
  or representative of their companies, from `attendanceKind` on `GET /api/me`
  and `companies` on `GET /api/me/onboarding`), the organizer's message when there
  is one, and every step with its purpose and status. Start opens the first step
  that needs something; Finish later goes to the app. Coming back part-way it reads "pick up where you left off"
  with how many steps are done, and every finished step can be opened to edit it
  (or only viewed, once its data is locked). With nothing open and no `?step=`
  the route redirects to the app home. The completion step's closing line
("everything is ready") is its lead, in the left column like every step's.

## Journey

Each step opens with why it is asked. Data the person already gave elsewhere
(the invite form, an application) is read back instead of asked again: food shows
what is recorded, with **It's correct** and **Change**; once it is locked it can
only be read, with who to contact about a mistake. Otherwise food is a choice
between two cards (no restrictions, or some), and an untouched question is never
taken for an answer.

Meals and activities (the RSVP step) lists the offers by day, each with its time,
place and when answers close; its description stays closed behind a control. Continue stays unavailable until every open activity
has an answer ("not sure" is one); there is no bulk "not sure" and no Skip. Leaving through a progress marker with gaps
marks each empty activity and moves focus to the first.

The public-profile and mentor steps ask first: the question opens the right
column on both, in the same style, followed by cards that each say what choosing
them means (set it up or do not take part), then any reasons. Picking one
enables Continue. When the server allows only one answer (a mentor who may not
opt out), there is no card to pick: the question reads that answer's consequence
and the dock's primary is the answer itself. Setting up then goes through public profile: what it shows, about you,
Create profile; mentor: what you help with, then when you expect to be at the
venue (now or any time before the event), Become a mentor. Reaching the end is
the opt-in, and the earlier parts stay mounted so nothing typed is lost. People
who do not attend as participants (sponsors, mentors, staff) read neutral public
profile copy: being scanned rather than their wristband, no project switch, "What
you do" instead of what they study, and no CV, which only reaches sponsors from
applicants (H56); My profile › Public profile follows the same rule. Reopening
a finished one starts on its fields. The share step lays the preview above three
numbered actions (format, photo, post). The format is the shared segmented control
(`TabBar`); Download and Share are both secondary, so Continue stays the step's one
primary. The image names the host and the city with a comma, never "·".

Every step shows one progress segment per step, named with its title and status;
each is a button that opens that step, finished ones included. A segment is
filled once its step is answered (done, skipped or declined); a step put off
with Remind me later, or read back but not yet confirmed, stays open. The bar and
the overview's "N of M done" count the same steps. The current step's segment is
taller, filled or not. Back returns to the
previous part or step, and from the first step to the overview.

**One way forward, one way back, quiet ways out.** Every dock has one anatomy: at
the leading edge, quiet (no fill), another way to answer (Change, Cancel) and then
the ways out; Back plus a single primary at the trailing edge: Continue on every step (it saves the step), except the explicit
opt-ins (Create profile, Become a mentor), Start on the overview and Finish on the
completion step. The primary is disabled until the step's own completion
condition holds, never a button that only fails. Nothing sits in the header beside
the event lockup. **Remind me later** records `defer` and moves on to the next open
step; **Skip** records `skip`. Each is offered only while the server lists that
action for the step (`STEP_EXITS` in `onboarding-flow.tsx`):

| Step | Continue is available when | Ways out |
|---|---|---|
| Your details | the form is valid (and food answered when asked there) | Remind me later |
| Food | a card is chosen, or the recorded answer is shown | Remind me later |
| Public profile | a card is chosen (set it up, or no profile) | Remind me later |
| Mentor profile | a card is chosen (become a mentor, or not); with one allowed answer, always | Remind me later |
| Meals and activities | every open activity has an answer ("not sure" counts) | Remind me later |
| Notifications | always: the defaults are an answer | Remind me later |
| Share that you're coming | an image was downloaded or shared | Skip, Remind me later |

The public-profile and mentor questions are single-choice cards (radios: a visible
selected state, arrow keys move the answer); the "no" card then Continue records
`decline`, which is why those steps have no Skip. Notifications has none because
Continue with the defaults already finishes it. The overview's quiet **Finish
later**, at the leading edge like every way out, leaves to `?next=` (or the app home) without recording a
decision, so open steps keep the banner up; a failed load offers the same. The
completion step has no way out: finishing is already the way out.

`/onboarding` (`apps/web/src/app/(app)/onboarding/page.tsx` →
`components/onboarding/onboarding-flow.tsx`):

| Step | Content | Persisted answers |
|---|---|---|
| `welcome` | Only when the organizer wrote a message (`welcomeMessage` in `GET /api/me/onboarding`): shown on the overview; starting the journey completes it | complete |
| `profile` | Account photo and identity fields (`PersonalDetails part="identity"`) | complete, defer |
| `dietary` | The dietary answer (`PersonalDetails part="dietary"`) | same |
| `networking` | The public-profile card: **create** (explicit opt-in), **decline** (the "no profile" card), **Remind me later** | complete / decline / defer, three distinct rows |
| `mentor_profile` | Publication and expertise (`MentorProfileEditor`); only listed when the server says the person holds `helpdesk:offer`; never required; `optOutKinds` (Event settings › Onboarding › Can opt out; default everyone but mentors) says who may decline it, and declining it ("I won't be a mentor", offered only in this step) drops the step in later editions too | complete, decline, defer |
| `rsvp` | "Meals and activities": per-activity attendance (catering RSVP component) grouped by day; listed while any activity offered to their kind can still be answered or changed, done once all are answered | complete, defer |
| `notifications` | First-run email choices (`NotificationChoices`, shared with the entry dialog) | complete, defer |
| `share` | `SocialSharing` card; the role line is localized from the attendance kind, and a representative of one company shows its name | complete (Continue, after downloading or sharing), skip, defer |
| `completion` | Confetti and the closing line only when nothing is left open (nothing under `prefers-reduced-motion`), the entrance ticket QR with its Wallet buttons beside the mobile app (official store badges and a direct APK download, `APP_STORE_LINKS`; the account menu's "Get the app" submenu keeps the same links after onboarding), one button per step still open, a pointer to My profile. A sponsor representative's primary action opens their company (`/enterprises/:id`, or the company list for several) instead of Finish, because their challenge, talk and merch live there | complete |

- **Resumable.** The step shown is `?step=` when valid, otherwise the first
  pending step. After a decision the flow re-reads the server state and moves to
  the next pending step; a reload or another device lands on the same place.
- **Answered here or elsewhere.** Each step carries `decided`: false when it
  reads as completed only because the data was given somewhere else. Those steps
  are offered once for review but never raise the banner or the entry. A step put
  off whose task is then done elsewhere reads as completed.
- **Server facts only.** Which steps exist, which decisions are offered
  (`actions`) and whether a step is required come from the response; the web
  offers a subset of them per step (the table above). No role or attendance-kind logic lives in the
  client, so participants, mentors, sponsors and staff share one code path.
- **Never blocking.** `OnboardingEntry` (in `AuthGuard`) offers the journey on
  the first page of each sign-in session (the flag is cleared on sign-in and
  sign-out), wherever the person lands, and only when steps are pending or were
  put off with Later. The
  page they came for travels as `?next=`, so **Later** (and finishing) returns
  there. Every page renders immediately and a failed read is ignored. Required
  steps are completion constraints only.
- **Banner.** While any step is pending or was put off with Later, the app
  shell shows "Finish setting up your experience" with a Continue link to
  `/onboarding` (`OnboardingBanner`, under the verification banner). Skipped and
  declined steps are the person's choice and do not keep it up; it is hidden on
  the journey itself and for people the journey does not apply to.
- **Revisiting a step.** The progress markers reopen any listed step. A step
  put off with Later can be answered or put off again (the server accepts a
  second decision while it is `deferred`). A completed step can be
  edited and saved again. Doing a step that had been skipped or declined records
  the change of mind, which the server accepts once its task is really done;
  repeating the same answer moves on without writing. A failed save is a
  toast named after the step, and the step stays open.
- **Leaving with edits.** Going to another step through the progress markers
  never drops what was typed. A form step (details, food, mentor, attendance)
  runs its own form: it validates, saves and completes the step, then continues
  to the chosen marker; if it does not validate it stays with its errors. The
  public-profile step saves a draft (the fields, still hidden and unanswered),
  because consent is only ever the explicit Create. The mentor step also asks
  when the mentor plans to be at the venue (the same intervals as the help desk,
  saved as they are added).
- **Networking consent** is only ever the explicit *create* answer, which saves
  the public profile with `directoryVisible: true`. *Decline* saves it hidden
  (disabling any earlier publication); *later* stores a deferral and touches
  nothing.
- **Participants never see a meal RSVP**, whatever the settings: the server
  does not list those activities for them.

## Mentor profile

One switch, **Appear as a mentor**, publishes both the mentor profile and, for
someone who is also a helper, the help desk profile (H61): saving writes
`/api/me/mentor-profile` and `/api/me/helper-profile` together. The journey step and My profile ›
Mentoring are the same form: the areas, the help desk's challenge alerts (only
hear about some challenges, or, for a sponsor, only their company's) and the venue plan below it.
The alerts are one choice, **Request alerts**: every challenge, only the company's
challenges (sponsors), or only some challenges, which opens the challenge picker.
It writes the same `ownChallengesOnly` / `challengeIds` pair as before.
Someone who does not attend as a participant reads a lead that says requests
arrive in the mobile app and that mentoring is not judging.

`GET/PUT /api/me/mentor-profile` (see [`directory.md`](./directory.md)). The
editor is the same component in onboarding and in My profile › Public profile
(shown only to holders of `helpdesk:offer`); bio, headline, photo and links stay
in the public-profile editor. Expertise uses `LibraryPicker` against the shared
profile-scope library, so values are searchable and addable by eligible holders.

## Organizer settings

Event settings › Onboarding (`EVENT_MANAGE`, own save scope) reads and writes
`GET/PUT /api/event/onboarding`: per step *enabled*, *required*, *applies to*
(participants, mentors, sponsors, staff) and *ask again on change*, plus the
welcome message in es/gl/en. A required step is always enabled and networking is
never required. Changing enabled/required/kinds raises the revision, which
re-opens skipped steps for people who already answered.

## Look

The journey fills the window: `JourneyStage` paints the event lockup
(`EventLockup`, from `BRAND_EVENT_LOCKUP` in `lib/brand-artwork.ts`), then the step's tint, symbol, title, progress and dock, and each step renders its content and a `JourneyDock` with its
own actions (see [`design-web.md`](./design-web.md#web-onboarding), onboarding). The route marks itself
with `data-immersive-page`, which hides the sidebar and the page padding; the
verification and other shell notices stay above it. Changing step moves focus to the
new title, slides the content in the direction of travel and blends the tint, or
changes at once under reduced motion.

Choices are a `RadioGroup` with `variant="card" size="lg"`
(`components/ui/radio-group.tsx`): icon, title and consequence. `forPerson`
(`lib/onboarding.ts`) shows the identity and dietary steps as finished and
read-only once their data is locked, and drops the welcome step without an
organizer message. The old
next-entry popups (dietary, meals, notifications) are gone; the journey and the
completion list replace them. Confetti on the completion step is decorative
(`aria-hidden`) and not rendered at all under reduced motion.

My profile keeps everything reachable afterwards, as settings sections: Public profile, Mentoring (Mentor profile and Help desk, only
for people who can offer help), RSVP (always available with event access; the meals and activities they were asked about, viewable and editable until each closes, or an explicit empty state), Wallet (passes, certificates and the share
image) and Preferences (language, shirt size, dietary) Account (identity, sign-in, active devices, roles) and Danger zone. `?tab=personal` opens Account. `?tab=help-desk` still opens Mentoring.

## Tests

Photo picker activation, multipart upload and session-photo refresh in the networking
and sharing steps are covered in Chromium and WebKit by
`e2e/browser/profile-regressions.spec.ts` (controlled API responses).

`apps/web/src/lib/onboarding*.test.ts`, `components/onboarding/*.test.tsx`,
`components/profile/mentor-profile-editor.test.tsx`; API:
`apps/api/test/directory/mentor-profile.test.ts`.
