# Public pages, indexing and legal

Part of the [web conventions](../../apps/web/README.md).

## Indexing

Only public information is indexed: home (`/`), `/timetable`, `/privacy`, `/terms`
and the public gallery (`/gallery`, open to anonymous viewers while the gallery
audience is public), plus `/llms.txt` (`app/llms.txt/route.ts`) describing them
and the read-only public JSON for assistants. Everything else is out: the root
layout sets `robots` metadata, `next.config.ts` sends `X-Robots-Tag: noindex`
on every route outside that list (static icons and generated images included),
`app/robots.ts` disallows all but the list, and the API
sends the same header on every response (photos, CVs, project files, wallet
images, certificates). Whatever is served from the public S3 host (company logos,
and any future public prefix such as gallery images) never passes through the API,
so the Caddy block of that host adds the header (`deploy/README.md`).
Images are never indexed (`noimageindex`). Adding a public page to the index means
adding its path to `INDEXABLE_PUBLIC_PATHS` in `lib/public-paths.ts` (which drives
`robots.ts` and the `headers()` rule) and giving the page `INDEXABLE_ROBOTS` metadata.

## Home, gallery and sponsors

Home opens `/event`, leading with the active hacking/judging countdown, and
groups the schedule and inbox; Projects groups `/my-project`
and `/gallery`. These retain their stable URLs with shared internal navigation.
The `/event` page reuses the public landing content inside the shared
application shell, limited to event information, announcements, challenges and
sponsors; schedule, applications and gallery remain in their own destinations.
Challenge records also retain the authenticated Home shell and navigation. `/gallery` and its records choose the same shell for signed-in viewers
and public chrome for anonymous visitors.

The landing (`/`, H49) leads with `LandingHero`: name, tagline, up to two actions and
a row of facts (countdown, dates, venue, duration, application deadline). Actions are
the ones that work now, in this order: apply (or join the reserve list), the gallery
once it is open to the public, the schedule. The session button stays in the top bar only.
A single open form is the hero action, with its deadline among the facts; two or more
get their own section. The next five activities are grouped by day (`LandingSchedule`).
Looks follow the HackUDC site inside this design system: full-width flat blocks from the
`--band*` tokens (`theme.css`), shared buttons, cards, bar and footer. The hero draws
the event lockup when the event name matches it, and the name in the display face
otherwise. The schedule sits on the deep block, which carries `dark` so every token
inside switches, and names companies instead of drawing their logos.
A section with nothing published is left out, heading and jump link included;
visitors cannot act on what is missing. Schedule and announcement text follow the
viewer's language.

Home and landing sponsors use the shared `SponsorGrid`: ascending enterprise priority,
theme-aware logos; a logo opens the company page (`/companies/:id`) for signed-in
viewers and the external website in a new tab for anonymous visitors. The public sponsor grid gives every mark padding regardless of the file’s built-in whitespace. `SponsorLogo`
draws artwork that runs into its own edges (no built-in margin, `useLogoBleed`) at
82% so it never touches its tile; text-sized inline marks pass `inset={false}`.

## Joint event and platform legal documents

The public `/terms` and `/privacy` documents in `src/components/legal/` cover
HackUDC participation and the hackOS instance operated by GPUL as one service.
They mirror the Spanish, Galician and English documents in the HackUDC website
repository (`src/pages/{terms,privacy}.md` and their locale variants). Update both
sets together when the joint policy changes, including the revision date. These
terms do not govern hackOS instances operated by third parties.

The signup notice accepts the joint terms and acknowledges reading the privacy
policy. It does not request blanket consent for data processing. Optional
permissions, including CV sharing and marketing, remain separate from that
notice and must not be inferred from account creation.

The event image clause mirrors the HackUDC website: it states that physical
attendance signifies consent to capture and use images by organizers, sponsor
representatives, other participants and participating entities for promotional,
social-media, commercial or other purposes. Keep this wording consistent in the
terms and privacy policy in all three languages.
