# Translations (H50)

How every text written in Spanish, Galician and English gets translated,
reviewed and kept up to date.

## Contents

- [The reader's language](#the-readers-language)
- [The language of a text](#the-language-of-a-text)
- [Rules](#rules)
- [Where it appears](#where-it-appears)
- [API](#api)
- [Places](#places)
- [Adding a multilingual text](#adding-a-multilingual-text)
- [Translation memory](#translation-memory)
- [Markdown](#markdown)
- [Provider](#provider)

## The reader's language

- Signed in, the account decides (`users.language`), on every device and after
  each load. It also wins over a language picked on the sign-in page.
- Signed out, the browser decides: the `hackos-language` cookie, local storage,
  the browser's own language and then Spanish, in that order.
- On the web `useLanguageChoice` is the only way to change it. It shows the
  language at once and saves it to the account; with `setLanguage` alone the old
  one comes back on the next load. The TV follows the venue instead (H41).
- Keep the record in state and resolve its texts on render, so a change of
  language needs no new read. An effect that loads or clears a form must not
  depend on `t`, or the change drops unsaved work.
- When the API writes names in the account's language, read them with
  `useServerResource(…, { namedByAccount: true })`.
- Chrome has no Galician data for `Intl` and would answer in the browser's own
  language. Write dates with `dateFormat` and lists with `joinNames`
  (`@hackos/shared/intl`), which fill it in; `formatEventDate` already does.
  Country names, numbers and relative times take `intlLocales`, which asks for
  Spanish instead. City answers keep the country in Spanish in every language.

`pnpm check:patterns` rejects a page-only `setLanguage`, translated text kept in
state and an `Intl` built from the bare language.

## The language of a text

Activities (H48) and company talks (H69) keep one text in its main language
(`primary_language`) and the others as translations.

- **The client says the language.** Every request with a new title carries
  `titleLanguage`, the writing language on screen. It is required in the clients'
  types, so a screen that forgets it does not compile. Only released apps omit
  it, and then the account's language is assumed.
- An open form keeps the language it was opened in. Changing the screen's
  language does not relabel what was typed.
- A title sent back unchanged never moves an activity to another language.
- **Moving a misfiled text.** The writing-language menu of the schedule form
  offers "This text is in English". It moves title and description, and leaves
  location and the other languages alone. When that language has text, the option
  swaps the two instead, so nothing is overwritten. It is saved with the form:
  `PATCH /api/schedule/:id` takes `translations`, where null empties a language.
- **Finding them.** The Translations page marks activities whose text looks
  written in another language (`@hackos/shared/misfiled-text`) and links to their
  form. It needs two different words that only that language has, at least one of
  them unusual in names, and none of the language it is filed under. Short titles
  and proper names are never marked, so an unmarked text may still be misfiled.
  Nothing changes on its own.
- A company edits its talk in the language it was first written in. Its text
  can be moved from the schedule form while it has an hour.

## Rules

- A text can be written in any language. The source is the first written one in
  the order Spanish, Galician, English.
- After an edit the source is the language just edited (`translationPlan`).
- Blank and outdated languages are always translated, and so are the written ones
  an edit left behind. With two typed by hand, only the third is. When nothing is
  blank or left behind, translating one text offers a new version of every other
  language. A form-wide `TranslateButton` without `edits` keeps to blank and
  outdated languages.
- A written text is only replaced when someone approves it, with the replaced
  text shown below the result.
- A translation is **outdated** when it came from an earlier version of the
  original. A text of more than three words that is identical to the English one
  also counts, until someone approves it: older forms copied English into blanks.
- Nothing machine-made is saved or shown to attendees until a person approves
  it, edited or not. Until then readers get the written language.
- Translation runs when someone asks for it or, for an activity, once it is
  saved. Never while typing, and saving never waits for it.
- Without a provider the translate action is hidden and everything, the
  Translations page included, still works by hand.

## Where it appears

- **Forms.** The writing-language menu of a field, or one `TranslateButton` for
  a form with several texts, opens the review dialog. Once a text is edited, a
  sparkle button beside that menu does the same until its translation is
  approved. The dialog shows the original first and every other language as an
  editable result. Each result is approved on its own or all at once. Approved
  texts go into the form and are saved with it.
- **Activity form.** Title, location and description each have the
  writing-language menu, on the web and on the phone. Changing the language
  changes it for the whole form. A dot on the button and "missing" beside a
  language say what that text lacks; a text nobody wrote lacks nothing. Its
  "Translate all" opens the review of the three.
- **After saving.** If a saved text lacks a language and there is a provider, the
  same review opens over the saved record. "Save translations" stores all the
  missing ones in one step through `approve`. "Later", or closing it, leaves the
  record as it is, and the same texts are not offered again on that device until
  one changes (`shouldOfferTranslations`, `postponeTranslations`). A text without
  letters, such as the room "2.4", is never offered.
  - On the web every form calls `useOfferTranslations`
    (`components/common/saved-translation-review.tsx`) with the type, the id and
    the stored texts: activities and their RSVP question, challenges and their
    judging panel, companies, sponsor FAQ and page instructions, application and
    project questions, judging rooms, the event tagline and the welcome message.
    It opens above the pages, so it survives a form that closes or a change of
    page. A challenge offers only what was just saved, because judging freezes the
    panel.
  - On the phone the schedule has its own `useSavedTranslationReview`.
  - Only whoever may approve that type sees it (`CONTENT_CAPABILITIES`). Company
    representatives do not (H44).
- **Before publishing an announcement.** Saving sends it, so the review opens
  before, on the web and on the phone: "Save with translations" or "Save without
  translating". Closing it returns to the form and sends nothing. An edit that
  leaves the texts alone does not ask.
- **Where nothing is offered.** Challenge alerts, Wallet alerts, dietary needs and
  certificate types cannot be saved with a language missing.
- **Written translations.** After saving, before publishing and in the activity form, the button for all never includes a
  result that would replace a written text. That one shows old and new, and is
  approved on its own or by typing over it (`keepsWritten`).
- **Failures.** Texts are asked for in up to six separate requests
  (`TranslationDrafts.loadEach`), so one that fails leaves the others in the
  review, with a retry for the rest.
- **Closing by mistake.** The form keeps the results and any corrections
  (`TranslationDrafts`), so reopening the dialog shows them without another
  request. A text that changed is translated again.
- **Translations page** (`/translations`, Control workspace). Lists stored
  content with missing or outdated languages, filtered by type and state.
  Approving there saves the record at once. A row stays in place after its last
  approval until the list is filtered again. It also lists activities that look
  filed under the wrong language.
- **Mobile.** The announcement and schedule forms open
  `components/translation-review-sheet.tsx`, with the same rules. The sparkle
  appears beside the language menu of the text that changed. The sheet opens to the top
  and wears the wash of the form that opened it. A long original is cut to four
  lines with "Show more"; results always show whole.

Web pieces: `components/common/translation-review.tsx` and
`lib/translations.ts`. Shared contracts: `packages/shared/src/translation.ts`.

## API

| Route | Who | Does |
|---|---|---|
| `GET /api/translations/availability` | Any writer | Whether a provider is configured |
| `POST /api/translations/suggest` | Any writer, 30 a minute | State and suggestions for the texts sent, from `source` when given; saves nothing in records |
| `POST /api/translations/reviewed` | Any writer | Remembers pairs approved inside a form |
| `GET /api/translations/content` | `TRANSLATION_CAPABILITIES` | Stored content the caller may edit, with its state |
| `POST /api/translations/approve` | `TRANSLATION_CAPABILITIES` | Saves approved texts in one record |

Writers are staff with a content capability and company representatives (H44).
Each content type needs its own capability (`CONTENT_CAPABILITIES`, H8).

`approve` sends what the reviewer saw. If the original or the translation
changed meanwhile the answer is `409 translation_changed` and nothing is saved.
Each write goes through its own module, with that module's locks, validation and
audit row (H53). Announcements are saved a whole language at a time, so
approving a title approves its message too.

`/api/announcements/translate` and `/api/schedule/translate` remain for released
app versions and use the same engine.

## Places

Activity locations (H48) and judging room names and locations (H29) are written
per language in `schedule.location_i18n`, `rooms.name_i18n` and
`rooms.location_i18n`. The event venue is one text.

- The plain column stays as the text for blank languages and for released app
  versions. It mirrors the first written language in the order English, Spanish,
  Galician. Null translations mean one text for every language.
- Writes take either the translations (`locationI18n`, `nameI18n`) or the plain
  text. A new plain text drops the translations, because an old one would send
  people to the wrong place. The inline location cell of the schedule table works
  this way.
- Clients resolve with `resolveLocation`, `resolveRoom` or `resolveScheduleText`
  (`@hackos/shared/localized-text`). Notifications, reminders and Live Activities
  are resolved on the server.
- An activity's location is reviewed with its title. A room appears on the
  Translations page once it has translations: a plain one, such as "2.4", has
  nothing to translate.

## Adding a multilingual text

1. Store it as `{es, gl, en}` and edit it with `MultilingualInput`,
   which already translates.
2. Export a `LocalizedContentSource` (`src/lib/localized-content.ts`) from its
   module: `list` reads the records, `edit` locks one and saves it with audit.
3. Add its type to `CONTENT_TYPES` and `CONTENT_CAPABILITIES`, the source to
   `modules/translation-review/review.ts` and its name to `CONTENT_TYPE_LABELS`.
   A singleton of the current edition also goes in `CURRENT_EDITION_CONTENT`.
4. If it can be saved with a language missing, call `useOfferTranslations` after
   saving, with the content under the same names as `list`.

## Translation memory

`translation_memory` stores which original each translation came from, keyed by
the hashes of both texts, not by record. It answers repeated texts without
calling the provider and reveals outdated translations. Wording reviewed by
staff wins over the machine's; wording from representatives is never suggested
to others. It is shared by all editions.

Because it is keyed by content, restoring an old original can mark a valid
translation as outdated. Approving it unchanged clears the mark.

## Markdown

`markdown-segments.ts` parses the text and sends only its prose. Markers, code,
URLs, raw HTML and placeholders stay local, so they are neither altered nor
billed. A sentence with inline formatting travels with short tags to keep word
order. If the provider breaks those tags, the sentence is translated in separate
runs instead.

## Provider

`TRANSLATE_PROVIDER` picks Google Cloud Translation v2
(`GOOGLE_TRANSLATE_API_KEY`) or a self-hosted LibreTranslate
(`LIBRETRANSLATE_URL`, `LIBRETRANSLATE_API_KEY`): see
[env-vars.md](../operations/env-vars.md). Adapters live in `modules/translations/provider/`.
Tests stub `fetch` and never call a live service.
