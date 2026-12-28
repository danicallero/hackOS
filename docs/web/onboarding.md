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

The public-profile and mentor steps ask **one question per page**, like the phone
([`mobile/account.md`](../mobile/account.md), "Onboarding journey"), and leave the rest
to My profile. The pages, what each one saves and what sharing publishes come from
`packages/shared/src/guided-profile.ts`, and their texts from `common.json`, so both
apps say the same. A text that names a place quotes it with `$t(inAccount)` or
`$t(inProfile)`, which each app defines.

| Step | Pages (`?part=`) |
|---|---|
| Public profile | `ask`, `name` (photo, surnames, project), `headline`, `bio`, `link`, `preview` |
| Mentor profile | `ask`, `topics`, `hours`, `preview` |

`ask` says what it is for and offers the answers as cards, each with its consequence.
Somebody who already shares, or already mentors, is offered to go through it or to
leave it as it is, never "Not now". A mentor who may not opt out has one card, already
chosen. Every question can be skipped: the primary reads **Skip** while the answer is
empty and untouched. The card under the question is the one a scanner opens
(`PersonCard`, also the top of `/people/:id`) and fills in while the person types; the
photo's switch is there only while there is a photo. `preview` says first what sharing
publishes, then shows the card, and its button is the only one that publishes.

The privacy rule lives in `hooks/use-guided-profile.ts`, the same as on the phone:

- While nobody can see the profile, each page saves only its own answer, hidden.
- Once somebody can (it is shared, or the help desk profile is published, because teams
  read the whole profile there), a save would show at once, so the answers wait for the
  last button. The GitHub account, and the photo where the stored one shows, are saved
  apart, so they are not offered then.
- What is typed waits in `sessionStorage`, so a reload, the browser's Back or the trip to
  GitHub does not lose it. Signing in or out clears it.
- "Not now", "Leave it as it is" and the last button read the server first. If the profile
  changed meanwhile, in another tab or on the phone, nothing is decided: the page changes
  and says so. "Not now" therefore never hides a profile shared elsewhere.

Offering help also shares the public profile, because the server does both together
(H61). `preview` says it first, only to somebody who does not share yet.

People who do not attend as participants (sponsors, mentors, staff) read neutral public
profile copy: being scanned rather than their badge, no project switch and "What you do"
instead of what they study; My profile › Public profile follows the same rule. The CV is
left to My profile. The share step lays the preview above three
numbered actions (format, photo, post). The format is the shared segmented control
(`TabBar`); Download and Share are both secondary, so Continue stays the step's one
primary. The image names the host and the city with a comma, never "·".

Every step shows one progress segment per step, named with its title and status;
each is a button that opens that step, finished ones included. A segment is
filled once its step is answered (done, skipped or declined); a step put off
with Remind me later, or read back but not yet confirmed, stays open. The bar and
the overview's "N of M done" count the same steps. The current step's segment is
taller, filled or not. Back returns to the
previous page or step, and from the first step to the overview.

**One way forward, one way back, quiet ways out.** Every dock has one anatomy: at
the leading edge, quiet (no fill), another way to answer (Change, Cancel) and then
the ways out; Back plus a single primary at the trailing edge: Continue on every step (it saves the step), except the explicit
opt-ins (Share my profile, Offer help as a mentor), Start on the overview and Finish on the
completion step. The primary is disabled until the step's own completion
condition holds, never a button that only fails. Nothing sits in the header beside
the event lockup. **Remind me later** records `defer` and moves on to the next open
step; **Skip** records `skip`. Each is offered only while the server lists that
action for the step (`STEP_EXITS` in `onboarding-flow.tsx`):

| Step | Continue is available when | Ways out |
|---|---|---|
| Your details | the form is valid (and food answered when asked there) | Remind me later |
| Food | a card is chosen, or the recorded answer is shown | Remind me later |
| Public profile | a card is chosen on the first page; always on the rest, unless a link or the text is not valid | Remind me later, from the first question on ("Not now" is the way out of `ask`) |
| Mentor profile | a card is chosen on the first page; always on the rest | Remind me later |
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
| `networking` | `NetworkingStep`: **Share my profile** (explicit opt-in) or leaving a shared one as it is, **Not now**, **Remind me later** | complete / decline / defer, three distinct rows |
| `mentor_profile` | `MentorStep`: topics, hours and **Offer help as a mentor**; only listed when the server says the person holds `helpdesk:offer`; never required; `optOutKinds` (Event settings › Onboarding › Can opt out; default everyone but mentors) says who may decline it, and declining it ("I won't be a mentor", offered only in this step) drops the step in later editions too | complete, decline, defer |
| `rsvp` | "Meals and activities": per-activity attendance (catering RSVP component) grouped by day; listed while any activity offered to their kind can still be answered or changed, done once all are answered | complete, defer |
| `notifications` | First-run email choices (`NotificationChoices`, shared with the entry dialog) | complete, defer |
| `share` | `SocialSharing` card; the role line is localized from the attendance kind, and a representative of one company shows its name | complete (Continue, after downloading or sharing), skip, defer |
| `completion` | Confetti and the closing line only when nothing is left open (nothing under `prefers-reduced-motion`), the entrance ticket QR with its Wallet buttons beside the mobile app (official store badges and a direct APK download, `APP_STORE_LINKS`; the account menu's "Get the app" submenu keeps the same links after onboarding), one button per step still open, a pointer to My profile. A sponsor representative's primary action opens their company (`/enterprises/:id`, or the company list for several) instead of Finish, because their challenge, talk and merch live there | complete |

- **Resumable.** The step shown is `?step=` when valid, otherwise the first
  pending step. After a decision the flow re-reads the server state and moves to
  the next pending step; a reload or another device lands on the same step. A step with
  several pages keeps the page in the URL (`?step=networking&part=bio`), one history entry
  each, so the browser's Back and Forward turn them. The page a step was left on is kept in
  this browser (`guidePlace` in `lib/onboarding.ts`) until the step is answered.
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
  never drops what was typed. A form step (details, food, attendance)
  runs its own form: it validates, saves and completes the step, then continues
  to the chosen marker; if it does not validate it stays with its errors. The
  public-profile and mentor steps save that page's answer by the rule above, still hidden
  and unanswered, because consent is only ever their last button.
- **Networking consent** is only ever the last page's button, which saves the public
  profile with `directoryVisible: true`. *Not now* saves it hidden, and is offered only
  while it is hidden; *later* stores a deferral.
- **Participants never see a meal RSVP**, whatever the settings: the server
  does not list those activities for them.

## Mentor profile

One switch, **Appear as a mentor**, publishes both the mentor profile and, for
someone who is also a helper, the help desk profile (H61): saving writes
`/api/me/mentor-profile` and `/api/me/helper-profile` together. The journey asks only the topics
and the hours; My profile › Mentoring has everything: the areas, the help desk's challenge alerts (only
hear about some challenges, or, for a sponsor, only their company's) and the venue plan below it.
The alerts are one choice, **Request alerts**: every challenge, only the company's
challenges (sponsors), or only some challenges, which opens the challenge picker.
It writes the same `ownChallengesOnly` / `challengeIds` pair as before.
In the journey, someone who does not attend as a participant reads that mentoring is
not judging.

`GET/PUT /api/me/mentor-profile` (see [`directory.md`](../features/public-profile.md)). The
editor is in My profile › Mentoring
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
own actions (see [`design/web.md`](../design/web.md#web-onboarding), onboarding). The route marks itself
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
