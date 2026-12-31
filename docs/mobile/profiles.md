# Profiles on the phone (H44, H55, H63)

How the app shows a person or a company, and the rules for their images. Who may see what is in
[public-profile.md](../features/public-profile.md).

- [Person](#person-profile)
- [Company](#company-screen-h44-h45-h59)
- [The profile page](#the-profile-page-h7-h55-935)
- [Opening at once](#opening-a-profile-h44-h55-h63-935)
- [Images and colour](#images-and-colour-h44-h45-h48)
- [Account photo](#account-photo-934)
- [Private photos and CV](#private-photos-and-cv)

## Person profile

`people/[id]` reads `GET /api/directory/:userId`. It looks the same from the diary, an activity or a help request.

- There is no list of people and no Save: only scanning someone adds them to the contacts.
- Favourite, Note and Remove from contacts show only for a contact, and the CV only when the API sends one. A speaker
  opened from the schedule has none of them until they are scanned.
- The note opens on its own sheet and saves itself. Lists never show it.
- A hidden profile and one the reader may not open both answer 404 and look the same: "Profile not available".

A row of these pages takes one press and then none for a second (`usePressOnce`), because repeated taps would open the page
several times.

## Company screen (H44, H45, H59)

`companies/[id]` reads `GET /api/enterprises/:id/profile`: description in the reader's language, representatives,
challenges already public and activities. Empty sections are left out.

Logos are the positive artwork on white, in both themes. `Logo` draws artwork that reaches its own edges at 84%, and does
the same with an image it cannot measure.

## The profile page (H7, H55, #935)

Account and every person's page are the same component: `ProfilePage` (`components/profile-page.tsx`), with its geometry in
`lib/profile-page.ts`.

| Gesture | Result |
| --- | --- |
| Scroll up | The avatar goes into the camera cutout, and the name becomes the bar's title |
| Pull down 120 pt from the top | The photo opens at full width, and the page refreshes |
| Push up 50 pt | The photo closes |
| Keep pulling an open photo | The photo viewer opens: pinch, double tap, drag to close |

What to know before changing it:

- **It is a native scroll view.** The header is inside it and drawn from the scroll position alone, so glides and bounces
  belong to the system. The page chooses a stop only at a release that would end inside the header.
- The photo is decoded once at full size, so it does not reload while it grows or shrinks.
- **Large text.** The measured height of the name and status feeds the layout, so they push the content down. In the bar
  and on the open photo both stop at the shared limit (`barScale`).
- **Long names** become one cut line in the bar, clear of the buttons on both sides.
- **Without a cutout above the page** (an iPad, a Duo with its side column, a pane beside the camera, any phone without one)
  the avatar leaves by the display's top edge. It scrolls away with the page with Reduce Motion, in a sheet and in a window
  on a Mac, where there is no black frame. `useAvatarIsland` (`components/avatar-suction.tsx`) decides.
- **One component draws it on every page:** `SuctionAvatar`, in that same file. A page only says where its photo is as it
  scrolls; do not mount the effect in another way. The route of a profile sets `scrollEdgeEffects` to `hidden`
  (`profileOptions`), because the system's own edge blurs that black into a shadow around the camera.
- **The pages of staff** (`PersonHeroPage`: a scanned person, an application) have the same way out in
  `components/person-hero-avatar.tsx`. Their photo scrolls with the page and starts into the camera near it, so any notice
  above the photo is fine. The bar's scroll-edge blur waits until the photo is gone, because it would cover it.
- **Beside a side column** the open photo runs under it and the titles stay in the readable part (`profileBand`). Whatever
  the page draws in the bar starts at `useBarTop`, below the display's corner.
- **Android's** scroll view does not go above the top, so the pull is the page's own gesture with the same limits. Its mask
  does not redraw while animating, so the neck to the camera is a drawn shape, without blur.
- The zoom that opens a profile also closes it with a downward drag, the same one that opens the photo. With a photo, only
  the swipe from the left edge closes it (`usePreventZoomTransitionDismissal`).
- The system's scroll-edge blur is off: the header is inside the scroll view and its own titles would blur.

The photo in Account keeps a stronger cache than others' ([below](#private-photos-and-cv)).

## Opening a profile (H44, H55, H63, #935)

A profile never opens blank. Lists write what their row shows (name, photo, headline, role) in `lib/profile-seed.ts`, and
the page draws it at once, with grey placeholders for the rest.

- It is in memory only, 300 entries at most, and is cleared on signing out.
- If the rest fails, the header stays with a short notice. Retry shows only when trying again can help (no connection, 429,
  5xx).

A new list that links to a profile must seed it.

## Images and colour (H44, H45, H48)

`ImageHero` washes a header in the page's own photo or logo, under a veil of the page's colour so that text keeps its
contrast.

- iOS blurs the drawn image, so a vector logo and a photo look the same. Android blurs with a style filter, and below
  Android 12 uses a single colour.
- `lib/image-tint.ts` works out the colour on the phone from a 24 by 24 copy. SVG logos, which the system cannot decode,
  are read by `lib/svg-tint.ts`. Lists prepare it before the page opens (`prefetchImageTint`).
- Colours are never stored, so a photo hidden later leaves no trace.
- The role is a pill drawn over the page, not a bar item: an item makes the whole bar take touches, and the floating Back
  stopped working.

People without a photo get a mascot chosen from their id. The rule and how to rebuild the drawings are in
[default avatars](../features/public-profile.md#default-avatars-934-h55).

## Account photo (#934)

The avatar of Account opens a menu to take, choose or remove the photo (`components/profile-photo-menu.tsx`).

1. The picker crops a square, and `lib/profile-photo.ts` makes a JPEG of 1024 px, lowering the quality until it fits the
   API's 5 MB.
2. `POST` or `DELETE /api/me/photo` runs with its own `Idempotency-Key`. `showOnProfile=true` also shows it on the
   networking profile.
3. The new address has another `?v=`, so every avatar reloads.

## Private photos and CV

- **Photos** need the session. `useApiImage` gives `expo-image` the cookie as a header (React Native's `Image` drops it on
  Android) and `cachePolicy="memory"`, so one hidden later is gone at the next launch. Only the signed-in person's own
  photo is also kept on disk, and it is deleted on signing out.
- Everything that shows the same photo must ask for it with `apiImageSource`, so it is not downloaded twice.
- **CV:** `useCvViewer` downloads it with the session to a private folder and then opens it: Quick Look on iOS, and pages
  drawn by the system on Android, deleted on closing (`modules/file-preview`). The app has no PDF engine of its own.
