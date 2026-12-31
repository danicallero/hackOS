# Account and onboarding on the phone

The Account screen, its pages and the onboarding journey. What others see of a profile is in
[profiles.md](./profiles.md); the server side is in [onboarding](../features/onboarding.md),
[public profile](../features/public-profile.md) and [account deletion](../features/account-deletion.md).

- [Account screen](#account-screen)
- [Language](#language-and-ios-h7-1918)
- [Food intolerances](#food-intolerances-h7)
- [Networking profile editor](#networking-profile-editor-934-935)
- [Onboarding journey](#onboarding-journey-h59-h61-h73)
- [Meals and activities](#personal-rsvp-answers-h59)
- [Storage and licences](#storage-and-licences)
- [Statistics](#statistics-h27)
- [Delete account](#delete-account-h54)

## Account screen

It draws `/api/me` under the shared [profile page](./profiles.md#the-profile-page-h7-h55-935). The Ticket button in the
bar opens the [wallet](./wallet.md) (H28).

- The names of the food intolerances are kept on the phone, so a phone that starts without connection does not show
  numbers.
- [My applications](./applications.md) shows their state and answers (H12-H15).
- Meals and activities appears only when `GET /api/me/rsvps` offers something. Event access alone does not show it.
- The staff rows are [Applications](./applications.md), Statistics and [Company tags](./diary.md#company-tags-935).
- Signing out without connection warns staff who scan that signing in again needs the server.

## Language and iOS (H7, #1918)

The account holds the language. iOS chooses the language of its own buttons, alerts and permission texts, so
`components/language-sync.tsx` and `lib/system-language.ts` keep both the same.

- `app.config.ts` declares English, Spanish and Galician. Permission texts are in
  `packages/shared/locales/{en,es,gl}/ios-permissions.json`, never in `app.json` or a plugin option; a test fails if a
  plugin adds one without the three languages.
- Before signing in, the app uses the phone's first language that hackOS has, or English.
- After signing in the account wins. It is written to `AppleLanguages`, which iOS reads when the app starts, so Apple's own
  texts change on the next launch.
- A language chosen for hackOS in the iOS Settings while signed in is saved to the account.
- iOS has no Galician. The app writes `gl, es`, and `CFBundleAllowMixedLocalizations` lets Apple's controls use Spanish
  instead of English.
- Native date pickers take `pickerLocale(language)`: the app's language with the phone's region and 12 or 24-hour setting.

Texts are in `packages/shared/locales/{en,es,gl}/mobile.json`, plus the `common.json` shared with the web.

## Food intolerances (H7)

The same fields as the onboarding's food step. "No restrictions" is an answer of its own (#933): `PATCH /api/me` stores it
as confirmed and empty. The page is read-only without connection and once `dietaryLocked`: after an accepted
application the person can give a first answer, and then only staff change it.

## Networking profile editor (#934, #935)

`app/networking-profile.tsx` edits the card in place, as others see it.

- **There is no Save.** Edits save themselves a moment after the last one, and on closing or leaving the app
  (`lib/networking-profile.ts`). Saves run one after another, and an answer never overwrites what was typed meanwhile. A
  failure keeps the edits and offers Retry.
- An invalid or repeated link is marked and left out without holding back the rest.
- **Sharing** is one switch. Turning it on asks first, with the full notice; turning it off never asks; a failure puts it
  back.
- **The eyes** hide the surname, the photo, the project and challenges, GitHub, Discord or the CV from whoever scans the person.
  Something hidden stays on the editor in grey. Adding a photo here opens its eye at once (`?showOnProfile=true`); the
  avatar of Account never changes it.
- **Preview** opens the pending card in the screen a scan opens (`PersonProfileScreen` with `preview`), which writes
  nothing.
- **Links:** up to six. LinkedIn, X and Instagram show the user name while the full address is stored
  (`@hackos/shared/social-links`). GitHub and Discord are the linked accounts, do not count, and are linked in the
  browser, which returns to the app (`lib/browser-sign-in.ts`). Their menu also changes the account or unlinks it.
- **CV:** one from the application always wins and is read-only here. Without it the phone uploads a PDF of 5 MB at most,
  replaces it or removes it.

SF Symbols has no brand marks. `plugins/withIosSocialGlyphs.js` turns `lib/social-glyph-paths.json` into iOS assets, so a
new mark needs a native build.

## Onboarding journey (H59, H61, H73)

`app/onboarding.tsx` walks the steps of `GET /api/me/onboarding` that are pending or put off. The person's details and the
share image are only on the web.

**Everything asked on entry is a step of this journey.** Do not add a sheet of its own for a new question.

### When it opens

`OnboardingPrompts` opens it once per launch and sign-in while there are steps. It does not open:

- over a scanner, or while the app is in the background;
- when a link, widget, shortcut or notification opened the app (`lib/launch-destination.ts`);
- over Meals and activities or Food intolerances, where the person is already answering.

The steps are read again each time the app comes to the front, so an activity offered meanwhile is asked then. Refreshing
the profile never reads them.

### Steps

Each step has Back and one main button. The only other way out is Remind me later, which records `defer` and shows only
when the server allows it. There is no Skip.

| Step | Continue needs |
| --- | --- |
| Food | An answer. One from an earlier edition that can still change is shown once per phone to review |
| Public and support profile | One of the answers on the first page. Then one page for the card and one for the help |
| Meals and activities | An answer to every open activity; "Not sure" counts |
| Notifications | Nothing |

- A step whose data cannot be read shows the error with Retry, and Remind me later leaves even if the server does not
  allow `defer`: no step may be without a way out (#1965).
- A step the server no longer has when it is answered is passed over.
- **Public and support profile.** One step while neither is answered (`onboarding-both-step.tsx`), two once one is. Pages, texts and what each saves are shared with the web
  (`@hackos/shared/guided-profile`), and the privacy rule is the same:
  [only the last button publishes](../web/onboarding.md#public-and-support-profile). The page reached is kept on the phone.
- **Notifications** first registers the phone, and waits five seconds at most, never while the system's question is open.
  A registered phone then chooses pushes, Live Activities and emails; without one only the emails are asked, and queue
  calls by email stay on.

## Personal RSVP answers (H59)

`/others/rsvps` and the onboarding step draw the same activities, grouped by day, with Yes, No and Not sure for each. There
is no answer for all at once.

- Closed answers, and all of them without connection, are read-only and keep the choice visible.
- Save sends only the changed answers that are still open. If one closed meanwhile the server refuses all of them: the app
  says why, reads the offers again and keeps the other answers ready to save.

## Storage and licences

- **Storage** shows the size of the offline cache, the downloaded passes and, for operators, the roster. Clear cache never
  touches the [queue of scans](./scanner.md#scanner-cache-encryption--isolation) or the session. Cached account data is
  separate per person and session, and is deleted on signing out.
- **Licences** come from `assets/licenses.json`. Run `pnpm --filter @hackos/mobile generate:licenses` and commit the result
  whenever a dependency is added, removed or updated. Native libraries that come inside those packages are not listed.

## Statistics (H27)

Staff who scan see their own counts and history (`/api/me/logistics/stats`). Holders of `LOGISTICS_STATS` also see the
event's (`GET /api/logistics/stats`); nobody else requests it.

## Delete account (H54)

- The page is built from `GET /api/me/removal-eligibility`: what is lost, what stays and which steps follow. The phone
  never works these out.
- It needs the server. Without connection it says so, and recovers on reconnecting or pulling down.
- The person types the code sent by email, or their password when `reauthenticationRequired`, and confirms once more. Each
  visit starts at the first page.
- Someone inside the venue can ask for it too. The account loses access at once and is deleted after staff register the
  exit.
