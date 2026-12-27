# Mobile person and company profiles (H44, H55, H63)

Used by Account, the diary, the scanner, the help desk and schedule links. Sharing rules: [`directory.md`](../directory.md).

## Person profile

`app/people/[id].tsx` (`components/person-profile-screen.tsx`) is a saved
person's full profile from `GET /api/directory/:userId` (the only directory
route left; there is no list and no Save, since only a scan adds someone):
large photo or initials, name, headline, Favorite / Note / CV tiles (the Note
tile reads "Edit note" once a note exists, and the note section appears only
then), bio, links, location (a `mappin`), project, challenges and
"Remove from diary", which then returns to the diary. iOS uses the transparent native detail
header (`transparentDetailHeaderOptions`, as the scanner's person detail), so
no bar covers the centered avatar; Android floats its own glass back button.

The scanner's person details use an adaptive neutral backdrop and translucent
cards, with text and controls adapting to light and dark appearances. The loading page and the
loaded one are the same `PersonHeroPage` (`components/person-hero-page.tsx`), so opening a person
never changes the ground under the photo.

On Android a person profile hides the native bar: the floating circle is its only back control, and the top band turns opaque once the name scrolls under it (H55, H63).

Company pages (`companies/[id]`) and person profiles open from a logo or avatar with the iOS zoom transition (`Link.AppleZoom` in `avatar-row.tsx` and the company rows; the profile's own logo/avatar is the `Link.AppleZoomTarget`): swipe from the edge to zoom back (or pull down, where no photo opens with that pull), and there is no grabber because they are pushed screens, not sheets. They draw their own bar: a soft blur once content passes under it, and the name beside the back button, on a wash of the page's ground, once the large name has scrolled away. The photo or logo colors the whole page. A company's page puts the logo, the favorite star and the website button on one line with the name under them (the star follows the name into the bar on glass; companies take no note here), then description, representatives, challenges and activities under the logo's blurred cover (page pieces: [`design-mobile.md`](../design-mobile.md)).

A person's page reads the same however it is opened (contact, activity or help request): on a stronger, more saturated wash of their photo's colour, one block under the centred photo and name: the location as a quiet line with its pin, then the bio, left-aligned under an About title, with one row under it (no hairline between) from the leading edge: the CV (its letters) and networks as bare glyphs, while a contact's Favorite (a star) and Note (its icon and word, one button) sit at the end of the location's line, or of the About title's line without a location, or of the glyph row with neither; without a bio the row stands under the header. The role is a centred line of text under the header; in the scanner's person page it sits under the email, and only missing event access is a capsule.

The note lives behind its button only: it opens on the activity creator's glass picker sheet, in the person's colour, the text written straight on it with no box and no keyboard until tapped, and it saves itself a moment after typing stops; the contacts list never previews it.

Then each section led by a large title over a hairline, every category as a translucent tag, and the helper's availability (whenever the help desk lets the reader see it) drawn straight on the wash with their presence as a small dot at the end of its title (the same dot and word as in the help desk's helper rows; scanners and the coverage report say "Inside the venue" too): companies and talks first (upcoming before past, three at most with See all opening the rest in a glass sheet), then availability, categories (all of them) and projects, each with its challenges under the company's logo.

A row of these pages (`PageRow`), like a reminder's, takes one press and then none for a second (`usePressOnce`): a push takes a moment to start, and repeated taps would stack copies.

## The profile page (H7, H55, #935)

Account and every `PersonProfileScreen` (diary,
networking preview, help desk) are one component: `useProfilePage` + `ProfilePage`
(`components/profile-page.tsx`), with the geometry and motion as pure worklets in
`lib/profile-page.ts`. The page is a native `Animated.ScrollView`, so the glide and the
bounce at both ends are the platform's own. Its only stops are taken at a release: a glide
that would come to rest inside the header goes on to rest or collapsed, whichever is
nearer that rest; any longer glide, and any glide a touch interrupts, stays where it is.
From the content, a short glide back stops on the collapsed header; only a release on the
header, or a fling across all of it, opens it again.
A glide past the closing point shuts the open photo as a push would.
The header (avatar or photo, name, status)
lives inside the scroll view, held in place by the offset, and is drawn from the
scroll offset alone, so a drag on the photo scrolls the page too. The photo is decoded once at full
size (`allowDownscaling={false}`) and the signed-in person's is kept in memory and on disk
(`memory-disk`), so shrinking into the island or opening never reloads it at another size;
the mascot is drawn only when there is no photo.

- **Rest.** Measured from the bar's button row (its centre is `barCentreY`): a 100 pt
  avatar 40 pt below it, the 28 pt name's line from 99 pt below and the status right under it; the
  content starts 20 pt under the status's foot, or under the name's when there is no status. An avatar that would touch the bar's keys
  (Account's Ticket) moves down below them (`accountAvatarDrop`).
- **Large text (H55).** The name and status grow with the system (`title1` and body) and
  wrap at accessibility sizes. Their measured heights feed `profilePageLayout`, so they
  push the content down and never touch each other or the avatar. In the bar and on the open
  photo, which are fixed, both stop at the shared cap (`barScale`).
- **Collapse.** Scrolling up draws the avatar into the camera cutout: its centre travels
  1:1 to the island, it shrinks as `(1 − s)^0.85`, a soft blurred copy and a darkening
  take over, and a black neck (`profileSuctionBlackPath`) joins it to the island. There is
  no resistance and no haptic on the way. The name stops on the button row and shrinks to
  a two-line bar title (name, status under it at 13 pt) docked at the bar's leading edge,
  clear of the keys on both sides (`titleRoom`); a name too wide crossfades to one
  truncated line; a status too wide for the bar's room does the same, so neither runs under
  the keys. Once the content passes under the bar, a band in the page's own tint (its wash, or
  the page colour on Account) fades in under the title: opaque through the bar, then soft,
  never the pale chrome material. Where the screen has a native bar on iOS 26 (a person's
  page), the system's soft scroll edge takes its place, as on company and activity pages: the
  titles are drawn over the scroll view, so the edge never blurs them. Beside a side column that
  bar draws no edge over the page, so the page's own band stays (#1915). The system's own scroll-edge blur is off: the header is in the scroll view
  and would blur its own titles.
- **Opening the photo.** Pulling past the top resists (`0.55·d / (1 + d/600)`) and, 120 pt
  of finger travel down, opens the photo with a rigid haptic: a full-width rectangle of
  width + 60 pt from the screen's top, aspect-filled, with the name and status white at
  its leading foot over an 88 pt blurred, darkened band; the content starts 15 pt below
  it. On the way the photo, the titles and the content share one progress and the titles are placed from
  the content's first row, so neither the photo nor a title crosses the rows (#1997). The open photo is never darkened or blurred. Pushing up 50 pt closes it 1:1 with a
  soft haptic, and the name rides up with it. Opening is also the page's refresh
  (`onExpand`). Pulling on further from the open photo opens the viewer.
- **Viewer** (`components/profile-photo-viewer.tsx`). The photo on black, a square
  centred vertically, flown out of the header's live frame from the same cached image, so
  it takes over only once drawn. Dragging up or down carries it with the finger while the
  black fades over the page; past the threshold it lands back on the header's open photo.
  It pinches, double-taps to zoom, and carries a glass close button and, on Account, a
  glass edit-photo menu (`ProfilePhotoMenu` with its own `trigger`).
- **Camera target.** `resolveProfileCameraTarget` (`lib/profile-avatar-collapse.ts`)
  places the island (Dynamic Island, notch, Android hole punch, top-connected occlusion
  regions). Where the camera is not above the page (a Duo's island in its side column, or
  an iPhone with no cutout, folded or open), the avatar drains straight up into the
  display's top edge over the band's middle instead (`TOP_EDGE_SLIT`); Reduce Motion and
  iPad keep it riding the page with no suction.
- **Beside a side column (H55).** The open photo spans the whole page, under the column
  too (`photoWidth`), and its titles stay in the band. The name's measured height feeds
  the layout, so a name the narrow band wraps pushes the status and content down, and on the
  open photo it grows upwards. Bar rows the page draws (docked titles, the no-access pill, glass
  keys, `ScrollBarTitle`, `FloatingBackButton`) start at `useBarTop`: below the display's
  rounded corner when the column takes the status bar and the top inset drops to 0. Docked
  titles start at the band when the native back item stands in the column
  (`barTitleInsets`). Account's native bar has no title (only the Ticket item), and on iOS
  its page runs under the side column like a person's profile, padding its rows itself, so
  the open photo reaches under the column too. The header centres on `profileBand`: only the
  part of the side column the page actually covers narrows it. On a folded Duo the wallet's
  close control stands in the side column, where the Ticket button that opened it was.
- **Android.** Its scroll view never goes above the top, so a drag down there is the
  page's own pull (`pullGesture`, simultaneous with the native scroll), with the same
  resistance, thresholds and haptics. The status bar stays, its icons on the appearance's side from
  the first frame, and hides only while the photo is open; `StatusBarRoom` keeps its room then, so
  nothing on the page moves.
  The neck is the drawn black shape itself (Android's mask view does not redraw an animated
  mask) and the blurred copy is left out. The soft bands are plain fades there, so they fade
  in with the scroll (`TopEdgeBlur`'s `progress`) instead of scaling a blur.
  The open photo's foot has a taller, translucent shade (`PROFILE_PHOTO_FOOT_SHADE`) in place of the
  blur: `TopEdgeBlur`'s near-solid Android fade is for bars, and over a photo it is a black slab.
  The shade at the top is iOS only, for the status bar Android hides there.
- The zoom transition a profile opens with also closes it on a downward drag, the same
  drag that opens the photo; with a photo only the swipe from the left edge closes it
  (`usePreventZoomTransitionDismissal`).
- The person page's identity comes from the page header: `ProfileCard` takes
  `pageHeader` and starts below it (location, links, actions, bio and the rest).

## Opening a profile (H44, H55, H63, #935)

Person profiles (diary, help desk
helper, requester) and the company screen never open on a blank loading screen.
Lists that link to them (the diary's people, the Companies album, the help desk
Helpers list and request rows, schedule speakers and companies, a challenge's
company, a company's Representatives, a person's companies) write what their
row shows into `lib/profile-seed.ts`: a memory-only LRU (300 entries) of
id, name, photo/logo, headline and help desk role, keyed by user, company or,
for a requester, request id. A loaded profile seeds itself and the people or
companies it lists. Nothing there is written to disk, and `useMe` clears it
with `clearProfileSeeds` on sign-out and session loss, next to
`clearPersistedPhotos`. On open, the screen draws the seeded header (avatar or
logo, name, headline, hero, a helper's role) on the first frame and gray
section placeholders below (`components/skeleton.tsx`: `SkeletonGroup` shares one light
shimmer sweep across its bars, static under Reduce Motion; `InfoRow loading` swaps a
value for the same bar; `SkeletonSection` has a `Section`'s shape);
the loaded sections then fade in (`RevealView`). Without a seed (a deep link)
the placeholders include the avatar and name. If the load fails with a seed, the
header stays and a compact notice ("Couldn't load the rest of this profile.",
or the offline notice with Reconnect) replaces the placeholders; Retry appears
only when retrying can help (offline, 429, 5xx). Without a seed the full-page
error stays, and 404/403 still shows "Profile not available".

## Company screen (H44, H45, H59)

`app/companies/[id].tsx`
(`components/company-profile-screen.tsx`) reads `GET /api/enterprises/:id/profile`
and follows Apple Music's artist page: a hero washed in the logo shown (the negative one in dark mode) by `ImageHero` (`components/ambient-hero.tsx`, below); lists and other screens still read a logo's single color (`useCompanyLogoTint`: the negative logo in dark mode, falling back to the positive logo's color when the negative is white or mono and has none), computed on the device by `lib/image-tint.ts` (`expo-image-manipulator` scales the logo to a 24x24 PNG in the cache, `lib/png-pixels.ts` decodes its RGBA with `fflate`, 8- or 16-bit since iOS writes wide-color photos as 16-bit PNGs; an SVG logo, which the platform decoders cannot read, gives the largest raster it embeds, else its fill/stroke colors, via `lib/svg-tint.ts`; `pickDominantColor` ignores transparent and near-white/black pixels and favors saturated buckets; nothing is stored server-side), darkened in dark mode,
neutral gray when null, and picks the white or black foreground for the name by
luminance), the logo in a rounded
card with a soft shadow (the negative logo in dark mode when present; artwork
that runs into its own edges is drawn at 84% so it never touches the card,
`useImageBleed`/`logoTouchesEdge`), the name, the description (in the reader's
language from `descriptionTranslations`, else `description`) clamped to four lines with "More", the website, then
Representatives (`ProfileRows`; opens
`people/[id]`), Challenges (opens `projects/challenge`, only those already
public) and Activities (opens `schedule/[id]`). Empty sections are omitted; a
hidden or missing company shows "Company not available". iOS uses the
transparent native header and the name joins the bar after 150 pt of scroll;
Android and cold links float a glass back button.

Company rows on person profiles also receive the negative logo and use it in dark mode.
Sponsor tiles without a negative variant keep the positive artwork on a white ground.
`Logo` (`components/company-logo.tsx`) draws every company: it reuses `useImageBleed` to render
edge-touching logos at 84%, shows a building without artwork and keeps a hairline on its small
tiles. Vector SVGs whose edges cannot be measured and images still being analyzed receive the same
inset. Person photos are cropped circles (`PersonAvatar`).

## Image heroes and tint (H44, H45, H48)

Person, company, challenge and project
pages wash their header in their image (photo, logo, the company's logo, the
first project image) with `ImageHero`: the image itself, enlarged and softly blurred
while retaining broad logo shapes (iOS `BlurView` with a full-strength
ultra-thin material matching the appearance, Android a 32 pt style `filter` blur;
below Android 12 the single-color wash), under a veil of the page color
(`ambientVeil`: 20% light, 45% dark, accounting for the native material
already adding its own wash; the profile headline uses the label color
there instead of gray) and masked to fade into the page, so each side keeps its own
color and labels keep the page's color. It is the same request as the avatar
or logo on the page: iOS blurs the rendered backdrop, so SVG logos and
raster photos have the same blur regardless of their source resolution;
Android blurs the untransformed image instead of fetching a transformed one, and private photos
stay in memory only (#934). Without an image the hero is `heroTint`'s wash
(blue for people, projects and challenges, gray for an uncollected company).
Every hero is 620pt tall and starts 300pt above the content to cover the
pull-down bounce; `heroTint` holds full strength over that first 45% so the
tint is strongest at the screen's top edge, then fades. A person's role (H8)
is a glass `RolePill` at the top right, level with Back; it leaves with the header and fades under
the open photo. It is drawn over the screen, not in the native bar: a bar item makes the
whole bar take touches and the floating back circle stopped responding. On Android the
challenge page (`components/challenge-detail.tsx`) hides the native bar and
draws the company page's `FloatingBackButton`, padding its content below the
status bar.

`lib/image-tint.ts` keeps an in-memory color per
image URL. `PersonAvatar` and `Logo` call `prefetchImageTint(uri)` for every
photo and logo a list renders, so the tint is computed before the page opens: in-flight
work is deduplicated, at most two decodes run at once, each after interactions.
The page's `useImageTint` reads the cache synchronously, so a prefetched hero
is already tinted; an uncached one shows the neutral hero and fades the tint in.
Colors are not persisted, so a photo hidden later leaves no trace after a
restart. The same decode also records whether the artwork reaches its own
edges (`useImageBleed`); the company album's round medallions shrink such a
logo from 74% to 62% so the circle does not cut its corners.

## Default person avatars (#934, H55)

`PersonAvatar` and the
native profile-avatar morph use the same transparent mascot composition and
background as the web, selected by the person's id through
`@hackos/shared/mascot-avatars`. The photo editor, account tab, diary, helper,
speaker and team-member surfaces pass this id; a real photo replaces the mascot
once loaded. A no-photo person header uses the assigned avatar background color. Missing or unavailable people keep their generic symbol. Assets,
selection algorithm and regeneration are documented in [`directory.md`](../directory.md#default-avatars-934-h55).

## CV viewer and private photos

The CV route needs the session, so `useCvViewer` (`components/cv-viewer.tsx`,
the CV wording over `usePrivateFile` in `components/file-viewer.tsx`) downloads
it with the session cookie (`expo-file-system`) into its own cache directory,
under the real file name, while the CV button shows its busy state; nothing
opens in between. On iOS the PDF then opens straight in Quick Look through the
local `modules/file-preview` module (paging, zoom, search and its own Share,
titled with the person's name). On Android the same module renders the pages
with the platform `PdfRenderer` into a cache directory and the viewer sheet
shows them in a scroll (title, close, Share in the header); the pages are
deleted when the sheet closes. The app bundles no PDF engine, which keeps the
binary small. Where the module is missing (Expo Go, a development client built
before it) or the PDF cannot be rendered, the sheet shows the file name and
Share. A CV that is gone or no longer shared (404) opens the sheet with
"Profile not available"; any other failure offers Retry, which opens Quick Look
once the download succeeds. **Native dependency:** `modules/file-preview`
needs a rebuilt development client and store build. The
app does not show the user's own
CV anywhere yet, so the viewer has one caller.

A hidden profile and a person the reader may not open both answer 404
and show one "Profile not available" state. Photos are authenticated API
routes: `useApiImage` (`components/person-avatar.tsx`) hands `expo-image` the
`apiImageSource` from `lib/directory.ts` — the session cookie as a header and a
cache key tagged with the session — and every caller keeps
`cachePolicy="memory"`, so a photo is never written to disk and one hidden later
is gone after the next launch. The fallback (initials or symbol) sits under the
photo, which dissolves in over it (`transition`, `IMAGE_FADE_MS`, instant under
Reduce Motion) while the fallback fades out (`useFallbackFade`), so initials
never jump to the photo. List rows, the profile avatar and its hero all ask for
the same `apiImageSource` (same cache key, memory policy), so a photo a list
drew is reused when its profile opens. Public sponsor logos use `expo-image`'s
default disk cache.
**Native dependency:** `expo-image` needs a
rebuilt development client and store build.
