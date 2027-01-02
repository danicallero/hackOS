# Onboarding on the web

The onboarding journey at `/onboarding`, and the "I'm going" image at its end. The server owns the steps,
their states and what each person may answer ([onboarding](../features/onboarding.md)); the web shows one step
at a time and saves each answer. It never blocks access to the event.

Code: `components/onboarding/` (`onboarding-flow.tsx`), `components/journey/`, `lib/onboarding.ts`.

## Entry

- **New account from an invitation:** `/verify-email?pending=1&next=/onboarding`, with Resend and Do it later.
  A verified address skips it, and opening the link goes on by itself when it signs the person in.
- **Confirmed place (H15):** the confirmation page from the email offers the journey
  before the ticket, with what the person gets from the steps they have left (nothing left, only the ticket); from My applications it
  opens at once when steps are left (`onboardingAfterConfirm`).
- **Each sign-in session:** `OnboardingEntry` offers it on the first page while a step is pending or put off.
  That page travels as `?next=`, so leaving returns to it. A failed read is ignored.
- **Banner:** `OnboardingBanner` stays while a step is pending or put off. Skipped and declined steps do not
  keep it.

`/onboarding` without `?step=` is an overview: who the person joins as, the organizer's message and every step
with its state. With nothing left it goes to the app's home.

## Journey

- **Server facts only.** The steps and their allowed `actions` come from the response. There is no role or
  attendance-kind logic in the client.
- **Resumable.** `?step=` selects the step, and `?part=` the page of a step with several, one history entry
  each. After each answer the state is read again. The page a step was left on stays in this browser until it
  is answered (`guidePlace`).
- **Answered elsewhere.** What the invitation form asked (shirt size, diet) is this edition's answer, and data
  locked by acceptance (H7) cannot change: neither is walked through, and both can be opened from the overview.
  Other details and diet with `decided: false`, such as those of an earlier edition, are offered once to review
  and never raise the banner.
- **Leaving with edits.** Going to another step validates and saves the form first; if it is not valid, the
  person stays with the errors.
- **Diet** that is already recorded is read back with It's correct and Change. An untouched question never
  counts as an answer. Once locked it is read-only (`forPerson`).

Each dock has Back and one primary at the end, and the quiet ways out at the start. The primary is disabled
until the step is complete.

| Step | Continue needs | Ways out |
| --- | --- | --- |
| Your details | A valid form | Remind me later |
| Food | A choice, or the recorded answer | Remind me later |
| Profile (`both`), public profile (`networking`), support profile | A choice on the first page; then nothing, unless what is typed is not valid | Remind me later |
| Meals and activities | An answer to every open activity; "not sure" is one | Remind me later |
| Notifications | Nothing: the defaults are an answer | Remind me later |
| Share, only when the event requires it or opened from the last page | The image was downloaded or shared | Remind me later when required; else only Back |

Remind me later records `defer`, and choosing the "no" card and Continue records
`decline`. Saving the last answer can already finish a step completed before, for example when an activity was
added since. The server then answers 409 to `complete`, or 404 if the step closed. The journey is read again, and goes on if nothing is left to record. The overview's Finish later records nothing. A representative's completion page leads to their
company in the portal instead of Finish, and lists what the company still has to prepare with its deadlines (H73).

### Public and support profile

A choice, one page to fill in and one to check, the same as [mobile](../mobile/account.md). The pages, what each
saves and what sharing publishes are in `packages/shared/src/guided-profile.ts`, and the texts in `common.json`.

Somebody asked about both profiles gets a single step, `both`, which exists only in the clients (`joinProfiles`).
Its first page has three answers: share and help, only share, or not now. It records the two steps of the
server, and a retry repeats only the answer that was not stored. Once one of them is answered, or teams already see
the profile, each is asked apart. Links to `networking` and `mentor_profile` open it.

`hooks/use-guided-profile.ts` keeps the privacy rule:

- **Consent is only the last button**, after a page that says what sharing publishes and shows the card others
  will see.
- While nobody can see the profile, each page saves its answer hidden. Once somebody can (it is shared, or the
  help desk profile is published), a save would show at once, so the answers wait for the last button. The
  GitHub or Discord account and a photo already on show are saved apart, so they are not offered then.
- What is typed waits in `sessionStorage`, so a reload or the trip to GitHub or Discord does not lose it. Signing in or
  out clears it.
- Not now, Leave it as it is and the last button read the server first. If the profile changed in another tab
  or on the phone, nothing is decided and the page says so. Not now never hides a profile shared elsewhere.
- Offering help also shares the public profile, because the server does both (H61). The last page says it
  first to somebody who does not share yet.
- People who do not attend as participants read neutral texts: no project switch, and what they do instead of
  what they study.

## Look

`JourneyStage` fills the window with the event lockup (`BRAND_EVENT_LOCKUP`,
[branding](../design/web.md#branding-a-deployment)), the progress, the title, the step's symbol and the dock,
and each step gives its content and a `JourneyDock` with its own actions. Styles: `styles/journey.css`.

- The tint is flat and comes from a schedule category color per step (`STEP_LOOK`).
- From 64rem there are two columns. Below 30rem of height the whole page scrolls instead of the content.
- An element with `data-immersive-page` hides the sidebar and the page padding.
- Changing step moves the focus to the new title. With reduced motion it changes at once and there is no
  confetti.
- A step with several pages gives each one its title through `JourneyPage`. Meals and activities uses it to ask its
  question there, because the answers of each row are only Yes, No and Not sure. The progress keeps the short name.

## Social sharing

`SocialSharing` (`social-sharing.tsx`) makes a personal "I'm going" image. It is offered on the last page and in My
profile › Wallet, and `ShareCardPreview` shows a sample on the confirmation page with an invented person.

**Role.** The image and the overview show the person's highest visible role (H8), as the Wallet pass does, or
the company when that role is Sponsor (the image, only when there is one). An organizer who also represents
a company shows as Organizer. `attendanceKind` is not a label:
somebody who takes part and also mentors is a participant there, whatever role is shown.

**Privacy.** The image never carries an email, QR, badge or ticket credential. `publicEventUrl` removes user,
query and fragment from the event link, so no token travels in it. There is no personal link preview, because
it would need a public URL for each person.

**Drawing** is on a canvas in the browser, exported as PNG at twice the size. No image service takes part.

| Format | Size | Use |
| --- | --- | --- |
| Landscape | 1200×630 | LinkedIn, X |
| Square | 1080×1080 | Feed |
| Portrait | 1080×1350 | Instagram feed. The profile grid crops to 3:4, so the content keeps a margin |
| Story | 1080×1920 | Nothing in the top 250 px or so nor the bottom 340 px or so, which Instagram covers |

- The photo is read with the session cookie into a blob. Drawing it from its URL would taint the canvas and
  block the export. If it fails, the person's [default
  avatar](../features/public-profile.md#default-avatars-934-h55) takes its place, with a note.
- The component owns the decoded bitmaps and closes them when they are replaced, removed or unmounted, and
  when they arrive late.
- The date and place are printed as given. Without them the image has none.

**Sharing** needs a press each time.

- LinkedIn and X accept no image through a link. Both download the PNG, copy the text and open the composer; a
  toast says to paste it. LinkedIn's `text` parameter is not documented by LinkedIn.
- Send image shows only when `navigator.canShare({ files })` is true. It is the only way that attaches the
  image. On a phone, Download offers the same sheet first, because its "Save image" reaches the gallery.

The texts are in `social-sharing.locales.json`, beside the component. The artwork in `public/onboarding/` is
copied from the Apple Wallet pass and the 404 page.

## Support profile and settings

My profile › Support team edits everything the journey left out. Appear in the support team publishes the support profile
and, for a helper, the help desk profile together (`/api/me/mentor-profile`, `/api/me/helper-profile`, H61).
Expertise uses `LibraryPicker` over the shared profile library.

Organizers set the steps in Event settings › Onboarding ([settings](../features/onboarding.md#settings)).
