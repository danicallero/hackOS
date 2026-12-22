/**
 * The mascot drawings of the empty-state set, for the web (H55): SVG
 * markup on a 120x90 canvas that some of them overhang. The order of each list
 * is the order its variants take turns in (`art-rotation`). These are HackUDC's
 * mascot and are NOT covered by the AGPL (BRANDING.md): apps reach them only
 * through their `brand-artwork.ts`.
 */
const BODY = `<path d="M46 50C49 42 51 33 49 23C41 20 39 9 47 4C55-1 68 3 69 13C70 19 65 22 62 24C59 33 60 42 67 47C78 50 87 57 96 68C90 70 85 69 81 68C75 76 62 78 52 74C40 69 39 59 46 50z" transform="translate(3 3)" fill="var(--muted)" stroke="none"/>
<path d="M46 50C49 42 51 33 49 23C41 20 39 9 47 4C55-1 68 3 69 13C70 19 65 22 62 24C59 33 60 42 67 47C78 50 87 57 96 68C90 70 85 69 81 68C75 76 62 78 52 74C40 69 39 59 46 50z"/>`;
const OPEN_EYES = `<g fill="currentColor" stroke="none"><ellipse cx="47" cy="9.5" rx="2.6" ry="4.2" transform="rotate(32 47 9.5)"/><ellipse cx="63.5" cy="15" rx="2.6" ry="4.2" transform="rotate(22 63.5 15)"/></g>`;
const BEAK = `<g transform="rotate(14 54.5 16)"><path d="M50.5 13.5q4-2.5 8 0q-2 4.500-4 6.500q-2-2-4-6.500z" fill="currentColor" stroke-width="1.4"/></g>`;
const FEET = `<path d="M56 75l-2 10m0 0l-8 2m8-2l6 2M69 75l3 9m0 0l-6 3m6-3l8 1"/>`;
const WING = `<path d="M59 55c11-2 23 3 32 13-12 2-26-1-32-13z"/>
<path d="M69 61l11 6" stroke-width="2"/>`;
const HELD_WING = `<g transform="translate(3 3)"><path d="M59 58c11 0 19-7 26-20 3-5 9-4 9 1 0 5-4 6-3 9-1 5-4 6-7 7-3 7-12 12-25 3z" fill="var(--muted)" stroke="none" /></g><path d="M59 58c11 0 19-7 26-20 3-5 9-4 9 1 0 5-4 6-3 9-1 5-4 6-7 7-3 7-12 12-25 3z" fill="var(--muted)" /><path d="M69 59c7-2 12-6 16-12" fill="none" stroke-width="2" />`;

const NOT_FOUND = `${BODY}
${OPEN_EYES}
${BEAK}
${WING}
${FEET}
<path d="M81 12c0-9 15-9 15-1 0 6-8 6-8 13"/><path d="M88 32v.5" stroke-width="4"/>
<path d="M32 9l-6-3M31 18l-7 1"/>`;
const NOT_FOUND_MAP = `${BODY}
${OPEN_EYES}
${BEAK}
${FEET}
<path d="M33 46l15-6 14 6 15-6 3 22-15 6-14-6-15 6z" fill="var(--muted)"/><path d="M48 40l2 22M62 46l2 22" stroke-width="2"/><path d="M39 56c4-5 7 3 12-1s6 6 14 1" stroke-width="2" stroke-dasharray="2 4"/><path d="M70 53l5 5m0-5l-5 5" stroke-width="2.4"/>
<path d="M78 62c9-4 16 0 20 7-8 1-15 0-19-3" fill="var(--muted)"/><path d="M33 58c-5-2-8 1-7 5 2 2 6 3 9 1" fill="var(--muted)"/>
<path d="M82 14c0-8 13-8 13-1 0 5-7 5-7 11"/><path d="M88 32v.5" stroke-width="4"/><path d="M32 9l-6-3M31 18l-7 1"/>`;
const NOT_FOUND_BOX = `<g transform="translate(4 8) scale(.92)">${BODY}
${WING}
${FEET}
<g transform="translate(3 3)"><path d="M34 -2l10-8h38l-10 8z" fill="var(--muted)" stroke="none" /></g><path d="M34 -2l10-8h38l-10 8z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M34 -2l10-8h38l-10 8z" fill="var(--muted)" stroke="none" /></g><path d="M34 -2l10-8h38l-10 8z" fill="none" /><g transform="translate(3 3)"><path d="M72 -2l10-8v31l-10 9z" fill="var(--muted)" stroke="none" /></g><path d="M72 -2l10-8v31l-10 9z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M72 -2l10-8v31l-10 9z" fill="var(--muted)" stroke="none" /></g><path d="M72 -2l10-8v31l-10 9z" fill="none" /><g transform="translate(3 3)"><path d="M34 -2h38v32H34z" fill="var(--muted)" stroke="none" /></g><path d="M34 -2h38v32H34z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M34 -2h38v32H34z" fill="var(--muted)" stroke="none" /></g><path d="M34 -2h38v32H34z" fill="none" /><g transform="translate(3 3)"><path d="M34 30l-13 8 6 4 14-12z" fill="var(--muted)" stroke="none" /></g><path d="M34 30l-13 8 6 4 14-12z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M34 30l-13 8 6 4 14-12z" fill="var(--muted)" stroke="none" /></g><path d="M34 30l-13 8 6 4 14-12z" fill="none" /><g transform="translate(3 3)"><path d="M72 30l13 5-5 6-15-11z" fill="var(--muted)" stroke="none" /></g><path d="M72 30l13 5-5 6-15-11z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M72 30l13 5-5 6-15-11z" fill="var(--muted)" stroke="none" /></g><path d="M72 30l13 5-5 6-15-11z" fill="none" /><path d="M46 24v-14m-5 8l5 7 5-7M61 24v-14m-5 8l5 7 5-7" fill="none" stroke-width="2.4" /><path d="M40 5h26" fill="none" stroke-width="2.4" /><g class="q"><path d="M92 16c0-10 14-10 14-1 0 7-8 6-8 13" fill="none" /><path d="M98 37v.5" fill="none" stroke-width="5" /></g><path d="M24 6l-7-3M24 17l-8 1" fill="none" /></g>`;
const SEARCH = `${BODY}
<g fill="currentColor" stroke="none"><ellipse cx="47" cy="9.5" rx="2.6" ry="4.2" transform="rotate(32 47 9.5)"/></g>
${BEAK}
${FEET}
<circle cx="71" cy="15" r="12" fill="var(--muted)"/>
<ellipse cx="70" cy="15.5" rx="4.6" ry="7" fill="currentColor" stroke="none" transform="rotate(20 70 15.5)"/>
<path d="M64.5 10c2-3 4-4 7-4" stroke-width="2"/>
<path d="M79 24l12 17" stroke-width="5"/>
<path d="M59 58c11 0 19-7 26-20 3-5 9-4 9 1 0 5-4 6-3 9-1 5-4 6-7 7-3 7-12 12-25 3z" fill="var(--muted)"/>
<path d="M69 59c7-2 12-6 16-12" stroke-width="2"/>
<path d="M92 7l4-5M97 17l7-2M30 12l-6-3M29 21l-7 1"/>`;
const SEARCH_BINO = `${BODY}
${BEAK}
${FEET}
<circle cx="44" cy="12" r="9" fill="var(--muted)"/><circle cx="67" cy="17" r="9" fill="var(--muted)"/><path d="M52 12c2-2 5-1 7 2"/>
<circle cx="43" cy="11.5" r="3.5" fill="currentColor" stroke="none"/><circle cx="68" cy="17.5" r="3.5" fill="currentColor" stroke="none"/>
<path d="M59 58c10 0 18-8 20-24 0-5-7-7-9-3-2 3 0 5-1 8-2 6-6 9-12 10" fill="var(--muted)"/><path d="M46 56c-8-4-13-16-13-30 1-5 7-5 8-1 1 4 0 6 1 9 1 5 3 8 7 11" fill="var(--muted)"/>
<path d="M88 6l4-5M93 16l7-2M22 8l-6-3M21 17l-7 1"/>`;
const INBOX = `<g transform="translate(-2 4) rotate(-7 56 60)">${BODY}
<g class="eyes"><path d="M45.5 12c1 3 5 3 6 0M59.5 12c1 3 5 3 6 0" fill="none" stroke-width="2" /></g>${BEAK}
</g><g transform="translate(3 3)"><path d="M20 58h20c3 14 29 14 32 0h36l-6 25q-1 4-5 4H31q-4 0-5-4z" fill="var(--muted)" stroke="none" /></g><path d="M20 58h20c3 14 29 14 32 0h36l-6 25q-1 4-5 4H31q-4 0-5-4z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M20 58h20c3 14 29 14 32 0h36l-6 25q-1 4-5 4H31q-4 0-5-4z" fill="var(--muted)" stroke="none" /></g><path d="M20 58h20c3 14 29 14 32 0h36l-6 25q-1 4-5 4H31q-4 0-5-4z" fill="none" /><g class="zz"><path d="M76 6h8l-8 9h8M90 -4h6l-6 7h6" fill="none" stroke-width="2.4" /></g>`;
const LIST = `${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${FEET}
<g transform="translate(3 3)"><path d="M82 8h26q4 0 4 4v34q0 4-4 4h-26q-4 0-4-4v-34q0-4 4-4z" fill="var(--muted)" stroke="none" /></g><path d="M82 8h26q4 0 4 4v34q0 4-4 4h-26q-4 0-4-4v-34q0-4 4-4z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M82 8h26q4 0 4 4v34q0 4-4 4h-26q-4 0-4-4v-34q0-4 4-4z" fill="var(--muted)" stroke="none" /></g><path d="M82 8h26q4 0 4 4v34q0 4-4 4h-26q-4 0-4-4v-34q0-4 4-4z" fill="none" /><g transform="translate(3 3)"><path d="M91 3h8q3 0 3 3v3q0 3-3 3h-8q-3 0-3-3v-3q0-3 3-3z" fill="var(--muted)" stroke="none" /></g><path d="M91 3h8q3 0 3 3v3q0 3-3 3h-8q-3 0-3-3v-3q0-3 3-3z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M91 3h8q3 0 3 3v3q0 3-3 3h-8q-3 0-3-3v-3q0-3 3-3z" fill="var(--muted)" stroke="none" /></g><path d="M91 3h8q3 0 3 3v3q0 3-3 3h-8q-3 0-3-3v-3q0-3 3-3z" fill="none" /><path d="M84 22l2 2 4-4M84 33l2 2 4-4M95 23h11M95 34h11M85 43h21" fill="none" />${HELD_WING}<path d="M32 9l-6-3M31 18l-7 1"/>`;
const FOLDER = `${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${WING}
${FEET}
<g transform="translate(3 3)"><path d="M22 46q0-4 4-4h20l7 8h41q4 0 4 4l-3 30q0 3-4 3H27q-4 0-4-3z" fill="var(--muted)" stroke="none" /></g><path d="M22 46q0-4 4-4h20l7 8h41q4 0 4 4l-3 30q0 3-4 3H27q-4 0-4-3z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M22 46q0-4 4-4h20l7 8h41q4 0 4 4l-3 30q0 3-4 3H27q-4 0-4-3z" fill="var(--muted)" stroke="none" /></g><path d="M22 46q0-4 4-4h20l7 8h41q4 0 4 4l-3 30q0 3-4 3H27q-4 0-4-3z" fill="none" /><path d="M23 58h72" fill="none" /><path d="M32 9l-6-3M31 18l-7 1"/>`;
const CLOCK = `<g transform="translate(-10 4)">${BODY}
<g class="eyes"><path d="M45.5 12c1 3 5 3 6 0M59.5 12c1 3 5 3 6 0" fill="none" stroke-width="2" /></g><g transform="translate(0 2.5)">${BEAK}
</g>${WING}
${FEET}
<g transform="translate(0 -4)"><g transform="translate(3 3)"><path d="M44 8C45-4 57-10 68-7C78-4 84 6 85 16L77 17C76 9 72 5 65 6z" fill="var(--muted)" stroke="none" /></g><path d="M44 8C45-4 57-10 68-7C78-4 84 6 85 16L77 17C76 9 72 5 65 6z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M44 8C45-4 57-10 68-7C78-4 84 6 85 16L77 17C76 9 72 5 65 6z" fill="var(--muted)" stroke="none" /></g><path d="M44 8C45-4 57-10 68-7C78-4 84 6 85 16L77 17C76 9 72 5 65 6z" fill="none" /><g transform="translate(3 3)"><path d="M42 9q12-8 25-1l-1 5q-12-6-23 1z" fill="var(--muted)" stroke="none" /></g><path d="M42 9q12-8 25-1l-1 5q-12-6-23 1z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M42 9q12-8 25-1l-1 5q-12-6-23 1z" fill="var(--muted)" stroke="none" /></g><path d="M42 9q12-8 25-1l-1 5q-12-6-23 1z" fill="none" /><g transform="translate(3 3)"><path d="M77 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--muted)" stroke="none" /></g><path d="M77 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M77 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--muted)" stroke="none" /></g><path d="M77 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="none" /></g></g><g transform="translate(68 39) scale(.55)" stroke-width="5"><circle cx="60" cy="50" r="28" fill="var(--muted)" stroke="none"></circle><circle cx="58" cy="48" r="27"></circle><path d="M58 48V30M58 48l12 8"></path><path d="M58 24v3M58 69v3M31 48h3M82 48h3" stroke-width="2.2"></path><path d="M36 24c-6-3-11 0-12 5"></path><path d="M80 24c6-3 11 0 12 5"></path><path d="M44 76l-6 9M72 76l6 9"></path></g><g class="zz"><path d="M92 6h8l-8 9h8M106 -4h6l-6 7h6" fill="none" stroke-width="2.4" /></g>`;
const ENVELOPE = `${BODY}
<g class="eyes">${OPEN_EYES}
</g>${WING}
${FEET}
<g class="carried"><g transform="translate(20 20) rotate(-14 20 13)"><g transform="translate(3 3)"><path d="M2 3q0-3 3-3h30q3 0 3 3v20q0 3-3 3H5q-3 0-3-3z" fill="var(--muted)" stroke="none" /></g><path d="M2 3q0-3 3-3h30q3 0 3 3v20q0 3-3 3H5q-3 0-3-3z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M2 3q0-3 3-3h30q3 0 3 3v20q0 3-3 3H5q-3 0-3-3z" fill="var(--muted)" stroke="none" /></g><path d="M2 3q0-3 3-3h30q3 0 3 3v20q0 3-3 3H5q-3 0-3-3z" fill="none" /><path d="M3 2l17 14 17-14" fill="none" /></g></g>${BEAK}
<path d="M32 9l-6-3M31 18l-7 1"/><g class="spark"><path d="M20 66H8M26 76H12" fill="none" /></g>`;
const DIPLOMA = `${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${FEET}
<path d="M34 0l20-10 22 10-22 9z" fill="currentColor" /><path d="M45 4c4 4 14 4 19 0" fill="none" stroke-width="4" /><path d="M75 1v12M75 13l-3 6M75 13l3 6" fill="none" stroke-width="2.4" /><g transform="translate(3 3)"><path d="M80 14q0-3 3-3h30q3 0 3 3v26q0 3-3 3H83q-3 0-3-3z" fill="var(--muted)" stroke="none" /></g><path d="M80 14q0-3 3-3h30q3 0 3 3v26q0 3-3 3H83q-3 0-3-3z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M80 14q0-3 3-3h30q3 0 3 3v26q0 3-3 3H83q-3 0-3-3z" fill="var(--muted)" stroke="none" /></g><path d="M80 14q0-3 3-3h30q3 0 3 3v26q0 3-3 3H83q-3 0-3-3z" fill="none" /><path d="M87 20h22M87 28h16" fill="none" /><g transform="translate(3 3)"><path d="M101 37a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--muted)" stroke="none" /></g><path d="M101 37a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M101 37a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--muted)" stroke="none" /></g><path d="M101 37a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="none" /><path d="M103 42l-2 8 5-3 4 3-1-8" fill="none" stroke-width="2" />${HELD_WING}<path d="M32 9l-6-3M31 18l-7 1"/>`;
const MEGAPHONE = `<g transform="translate(12 0)">${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${WING}
${FEET}
</g><g transform="translate(68 -8) scale(-.6 .6)" stroke-width="4.6"><path d="M26 42h14l34-16v52L40 62H26a4 4 0 0 1-4-4V46a4 4 0 0 1 4-4z" fill="var(--muted)"></path><path d="M40 42v20M34 62l4 18h10l-4-18"></path><path d="M74 26v52"></path><path d="M84 40c5 6 5 14 0 20"></path><path d="M92 30c9 10 9 30 0 40"></path></g><g class="spark"><path d="M90 8l6-4M92 18l8-1" fill="none" /></g>`;
const TROPHY = `${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${FEET}
<g transform="translate(3 3)"><path d="M80 12h30v12c0 21-30 21-30 0z" fill="var(--muted)" stroke="none" /></g><path d="M80 12h30v12c0 21-30 21-30 0z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M80 12h30v12c0 21-30 21-30 0z" fill="var(--muted)" stroke="none" /></g><path d="M80 12h30v12c0 21-30 21-30 0z" fill="none" /><path d="M80 16c-10 0-10 15 4 15M110 16c10 0 10 15-4 15M95 40v9M85 52h20" fill="none" />${HELD_WING}<path d="M32 9l-6-3M31 18l-7 1"/>`;

export const EMILIA_ART = {
  lost: [NOT_FOUND, NOT_FOUND_MAP, NOT_FOUND_BOX],
  search: [SEARCH, SEARCH_BINO],
  inbox: [INBOX],
  list: [LIST],
  folder: [FOLDER],
  clock: [CLOCK],
  envelope: [ENVELOPE],
  diploma: [DIPLOMA],
  megaphone: [MEGAPHONE],
  trophy: [TROPHY],
  challenges: [TROPHY, NOT_FOUND_MAP, SEARCH],
};

/** The mascot in parts, so it can walk, look and blink. Soles rest on the box's bottom edge. */
export const EMILIA_STANDING = {
  box: { x: 34, y: -4, width: 68, height: 92 },
  body: `${BODY}${WING}`,
  beak: BEAK,
  eyes: {
    open: OPEN_EYES,
    closed: `<path d="M43.5 9.5c1.5 2.5 4.5 2.5 6 0M60 15c1.5 2.5 4.5 2.5 6 0" stroke-width="2"/>`,
  },
  /** Each swings around its hip. */
  legs: [
    { markup: `<path d="M56 75l-2 10m0 0l-8 2m8-2l6 2"/>`, hip: [56, 75] },
    { markup: `<path d="M69 75l3 9m0 0l-6 3m6-3l8 1"/>`, hip: [69, 75] },
  ],
} as const;

/** The `lost` drawing where the mascot holds a map. */
export const LOST_MAP_VARIANT = 1;

export type MascotArtKind = keyof typeof EMILIA_ART;

/** What a deployment without its own mascot draws for a missing page or record. */
export const GENERIC_LOST_ART = `<circle cx="60" cy="48" r="30" fill="var(--muted)" stroke="none"/>
<path d="M49 34c0-15 23-15 23-1 0 10-12 10-12 22"/>
<path d="M60 68v.5" stroke-width="4"/>
<path d="M96 14l4-5M102 22l7-2M24 14l-4-5"/>`;
