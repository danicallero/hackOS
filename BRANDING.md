# Branding and licensing

hackOS's **code** is licensed under [AGPL-3.0-only](LICENSE.md).

The HackUDC and GPUL **brand and artwork are not covered by that license**.
They are the property of GPUL, for and by HackUDC, and may not be used by other
events or deployments. That includes the HackUDC and GPUL names and logos, the
hexagon mark, the mascots (Emilia and the avatar set), and the illustrations
(seagull, wallet pass and certificate art). A fork or another
event's deployment must replace them with its own before going live.

## Where the HackUDC brand lives

| What | Where |
|---|---|
| Palette, typefaces | `apps/web/src/styles/theme.css`, `apps/web/public/fonts` |
| Hexagon mark and wordmark | `apps/web/public/icons/brand-mark.svg`, `apps/web/src/components/common/brand.tsx`, the flag of the `ship` drawing in `packages/shared/src/mascot-art.ts`, mobile splash/icon assets |
| Auth and error illustration | `apps/web/src/lib/brand-artwork.ts`, `apps/web/public/brand`, `apps/web/public/errors` |
| Mascot drawings of empty states, and Emilia and her friends (crab, scallop, shrimp) on the auth footer (web only) | `packages/shared/src/mascot-art.ts` (`EMILIA_ART`, `EMILIA_STANDING`, `EMILIA_FRIENDS`, and `SAMPLE_LOGOS`: the friends as logos of example companies), chosen in `apps/web/src/lib/brand-artwork.ts` and `apps/mobile/lib/brand-artwork.ts` |
| Event lockup in the onboarding header | `BRAND_EVENT_LOCKUP` in `apps/web/src/lib/brand-artwork.ts`, `apps/web/public/brand/hackudc-lockup.svg` |
| Event lockup in the mobile onboarding journey | `BRAND_EVENT_LOCKUP` in `apps/mobile/lib/brand-artwork.ts`, `apps/mobile/assets/brand/hackudc-lockup.svg` |
| Link preview card | `BRAND_SHARE` in `apps/web/src/lib/brand-artwork.ts`, `apps/web/public/icons/brand-mark.svg`, `apps/web/public/brand/hackudc-lockup.svg` |
| Cookie notice, onboarding and share-card art | `apps/web/public/ursula-cookie.png`, `apps/web/public/onboarding` |
| App Store offer on the landing page (iOS visitors) | `apps/web/src/lib/env.ts` (`NEXT_PUBLIC_IOS_APP_STORE_ID`, empty turns it off) |
| Mascot avatars | `packages/shared/src/mascot-avatars.ts`, `packages/shared/assets/avatars` |
| Store identity: bundle/package `com.hackudc.os`, App Store ID | `apps/mobile/app.json`, `apps/mobile/eas.json` (`ascAppId`), `apps/mobile/lib/env.ts` (override `EXPO_PUBLIC_IOS_APP_STORE_ID`) |
| Campaign pieces (render lab) | `apps/render/src/brand/hackudc-2027.ts`: points at the repo files above; the official logo pack, characters and illustrations stay outside git in the folder named by `HACKOS_BRAND_DIR` (`docs/features/campaign-render.md`) |
| Wallet pass, certificate and email art | `apps/api/assets`, `apps/api/src/modules/notifications/templates.ts` |

Not every entry above is configurable yet: the auth and error artwork is
(`brand-artwork.ts`, where `null` draws generic art); the rest are fixed files to be replaced in place until
they move behind the same kind of registry. See
[docs/design/web.md § Branding a deployment](docs/design/web.md#branding-a-deployment).
