/**
 * The mascot drawings of the empty-state set, for the web and the app (H55): SVG
 * markup on a 120x90 canvas that some of them overhang. The order of each list
 * is the order its variants take turns in (`art-rotation`). These are HackUDC's
 * mascot and are NOT covered by the AGPL (BRANDING.md): apps reach them only
 * through their `brand-artwork.ts`.
 */
import { SAMPLE_LOGO_SHADES } from "@hackos/shared/mascot-avatars";
import type { QueueStep } from "@hackos/shared/queue-ladder";

const BODY = `<path d="M46 50C49 42 51 33 49 23C41 20 39 9 47 4C55-1 68 3 69 13C70 19 65 22 62 24C59 33 60 42 67 47C78 50 87 57 96 68C90 70 85 69 81 68C75 76 62 78 52 74C40 69 39 59 46 50z" transform="translate(3 3)" fill="var(--muted)" stroke="none"/>
<path d="M46 50C49 42 51 33 49 23C41 20 39 9 47 4C55-1 68 3 69 13C70 19 65 22 62 24C59 33 60 42 67 47C78 50 87 57 96 68C90 70 85 69 81 68C75 76 62 78 52 74C40 69 39 59 46 50z"/>`;
const LEFT_EYE = `<ellipse cx="47" cy="9.5" rx="2.6" ry="4.2" transform="rotate(32 47 9.5)"/>`;
const RIGHT_EYE = `<ellipse cx="63.5" cy="15" rx="2.6" ry="4.2" transform="rotate(22 63.5 15)"/>`;
const OPEN_EYES = `<g class="open-eyes" fill="currentColor" stroke="none">${LEFT_EYE}${RIGHT_EYE}</g>`;
const BEAK = `<g transform="rotate(14 54.5 16)"><path d="M50.5 13.5q4-2.5 8 0q-2 4.500-4 6.500q-2-2-4-6.500z" fill="currentColor" stroke-width="1.4"/></g>`;
const FEET = `<path d="M56 75l-2 10m0 0l-8 2m8-2l6 2M69 75l3 9m0 0l-6 3m6-3l8 1"/>`;
const WING = `<path d="M59 55c11-2 23 3 32 13-12 2-26-1-32-13z"/>
<path d="M69 61l11 6" stroke-width="2"/>`;
const HELD_WING = `<g transform="translate(3 3)"><path d="M59 58c11 0 19-7 26-20 3-5 9-4 9 1 0 5-4 6-3 9-1 5-4 6-7 7-3 7-12 12-25 3z" fill="var(--muted)" stroke="none" /></g><path d="M59 58c11 0 19-7 26-20 3-5 9-4 9 1 0 5-4 6-3 9-1 5-4 6-7 7-3 7-12 12-25 3z" fill="var(--muted)" /><path d="M69 59c7-2 12-6 16-12" fill="none" stroke-width="2" />`;

const NOT_FOUND = `${BODY}
<g class="turn-lost-look">${OPEN_EYES}
${BEAK}</g>
${WING}
${FEET}
<g class="turn-lost-mark"><path d="M81 12c0-9 15-9 15-1 0 6-8 6-8 13"/><path d="M88 32v.5" stroke-width="4"/></g>
<path d="M32 9l-6-3M31 18l-7 1"/>`;
const NOT_FOUND_MAP = `${BODY}
<g class="turn-map-eyes">${OPEN_EYES}
${BEAK}</g>
${FEET}
<path d="M33 46l15-6 14 6 15-6 3 22-15 6-14-6-15 6z" fill="var(--muted)"/><path d="M48 40l2 22M62 46l2 22" stroke-width="2"/><path d="M39 56c4-5 7 3 12-1s6 6 14 1" stroke-width="2" stroke-dasharray="2 4"/><g class="turn-map-cross"><path d="M70 53l5 5m0-5l-5 5" stroke-width="2.4"/></g><g class="turn-map-dot" opacity="0"><circle cx="39" cy="56" r="2.6" fill="currentColor" stroke="none"/></g>
<path d="M78 62c9-4 16 0 20 7-8 1-15 0-19-3" fill="var(--muted)"/><path d="M33 58c-5-2-8 1-7 5 2 2 6 3 9 1" fill="var(--muted)"/>
<g class="turn-map-mark"><path d="M82 14c0-8 13-8 13-1 0 5-7 5-7 11"/><path d="M88 32v.5" stroke-width="4"/></g><path d="M32 9l-6-3M31 18l-7 1"/>`;
const NOT_FOUND_BOX = `<g transform="translate(4 8) scale(.92)">${BODY}
${WING}
${FEET}
<g class="turn-box-eyes">${OPEN_EYES}${BEAK}</g><g class="turn-box-lid"><g transform="translate(3 3)"><path d="M34 -2l10-8h38l-10 8z" fill="var(--muted)" stroke="none" /></g><path d="M34 -2l10-8h38l-10 8z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M34 -2l10-8h38l-10 8z" fill="var(--muted)" stroke="none" /></g><path d="M34 -2l10-8h38l-10 8z" fill="none" /><g transform="translate(3 3)"><path d="M72 -2l10-8v31l-10 9z" fill="var(--muted)" stroke="none" /></g><path d="M72 -2l10-8v31l-10 9z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M72 -2l10-8v31l-10 9z" fill="var(--muted)" stroke="none" /></g><path d="M72 -2l10-8v31l-10 9z" fill="none" /><g transform="translate(3 3)"><path d="M34 -2h38v32H34z" fill="var(--muted)" stroke="none" /></g><path d="M34 -2h38v32H34z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M34 -2h38v32H34z" fill="var(--muted)" stroke="none" /></g><path d="M34 -2h38v32H34z" fill="none" /><g transform="translate(3 3)"><path d="M34 30l-13 8 6 4 14-12z" fill="var(--muted)" stroke="none" /></g><path d="M34 30l-13 8 6 4 14-12z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M34 30l-13 8 6 4 14-12z" fill="var(--muted)" stroke="none" /></g><path d="M34 30l-13 8 6 4 14-12z" fill="none" /><g transform="translate(3 3)"><path d="M72 30l13 5-5 6-15-11z" fill="var(--muted)" stroke="none" /></g><path d="M72 30l13 5-5 6-15-11z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M72 30l13 5-5 6-15-11z" fill="var(--muted)" stroke="none" /></g><path d="M72 30l13 5-5 6-15-11z" fill="none" /><path d="M46 24v-14m-5 8l5 7 5-7M61 24v-14m-5 8l5 7 5-7" fill="none" stroke-width="2.4" /><path d="M40 5h26" fill="none" stroke-width="2.4" /></g><g class="turn-box-mark"><path d="M92 16c0-10 14-10 14-1 0 7-8 6-8 13" fill="none" /><path d="M98 37v.5" fill="none" stroke-width="5" /></g><path d="M24 6l-7-3M24 17l-8 1" fill="none" /></g>`;
const SEARCH = `<g class="turn-bino-lean">${BODY}
<g fill="currentColor" stroke="none"><ellipse cx="47" cy="9.5" rx="2.6" ry="4.2" transform="rotate(32 47 9.5)"/></g>
${BEAK}
${FEET}
<circle cx="71" cy="15" r="12" fill="var(--muted)"/>
<ellipse cx="70" cy="15.5" rx="4.6" ry="7" fill="currentColor" stroke="none" transform="rotate(20 70 15.5)"/>
<path d="M64.5 10c2-3 4-4 7-4" stroke-width="2"/>
<path d="M79 24l12 17" stroke-width="5"/>
<path d="M59 58c11 0 19-7 26-20 3-5 9-4 9 1 0 5-4 6-3 9-1 5-4 6-7 7-3 7-12 12-25 3z" fill="var(--muted)"/>
<path d="M69 59c7-2 12-6 16-12" stroke-width="2"/>
</g><g class="turn-glint"><path d="M92 7l4-5M97 17l7-2M30 12l-6-3M29 21l-7 1"/></g>`;
const SEARCH_BINO = `<g class="turn-bino-lean">${BODY}
${BEAK}
${FEET}
<circle cx="44" cy="12" r="9" fill="var(--muted)"/><circle cx="67" cy="17" r="9" fill="var(--muted)"/><path d="M52 12c2-2 5-1 7 2"/>
<circle cx="43" cy="11.5" r="3.5" fill="currentColor" stroke="none"/><circle cx="68" cy="17.5" r="3.5" fill="currentColor" stroke="none"/>
<g transform="translate(59 58) rotate(-27) scale(.95 .95) translate(-59 -58)" stroke-width="3.3">${HELD_WING}</g><g transform="translate(46 56) rotate(42) scale(-.95 .95) translate(-59 -58)" stroke-width="3.3">${HELD_WING}</g>
</g><g class="turn-glint"><path d="M88 6l4-5M93 16l7-2M22 8l-6-3M21 17l-7 1"/></g>`;
const INBOX = `<g transform="translate(-2 4) rotate(-7 56 60)"><g class="turn-breath">${BODY}
<g class="eyes"><path d="M45.5 12c1 3 5 3 6 0M59.5 12c1 3 5 3 6 0" fill="none" stroke-width="2" /></g>${BEAK}
</g></g><g transform="translate(3 3)"><path d="M20 58h20c3 14 29 14 32 0h36l-6 25q-1 4-5 4H31q-4 0-5-4z" fill="var(--muted)" stroke="none" /></g><path d="M20 58h20c3 14 29 14 32 0h36l-6 25q-1 4-5 4H31q-4 0-5-4z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M20 58h20c3 14 29 14 32 0h36l-6 25q-1 4-5 4H31q-4 0-5-4z" fill="var(--muted)" stroke="none" /></g><path d="M20 58h20c3 14 29 14 32 0h36l-6 25q-1 4-5 4H31q-4 0-5-4z" fill="none" /><g class="turn-z"><path d="M76 6h8l-8 9h8" fill="none" stroke-width="2.4" /></g><g class="turn-z-late"><path d="M90 -4h6l-6 7h6" fill="none" stroke-width="2.4" /></g>`;
const LIST = `${BODY}
<g class="eyes"><g class="turn-list-eyes">${OPEN_EYES}</g>
</g><g class="turn-list-eyes">${BEAK}</g>
${FEET}
<g transform="translate(3 3)"><path d="M82 8h26q4 0 4 4v34q0 4-4 4h-26q-4 0-4-4v-34q0-4 4-4z" fill="var(--muted)" stroke="none" /></g><path d="M82 8h26q4 0 4 4v34q0 4-4 4h-26q-4 0-4-4v-34q0-4 4-4z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M82 8h26q4 0 4 4v34q0 4-4 4h-26q-4 0-4-4v-34q0-4 4-4z" fill="var(--muted)" stroke="none" /></g><path d="M82 8h26q4 0 4 4v34q0 4-4 4h-26q-4 0-4-4v-34q0-4 4-4z" fill="none" /><g transform="translate(3 3)"><path d="M91 3h8q3 0 3 3v3q0 3-3 3h-8q-3 0-3-3v-3q0-3 3-3z" fill="var(--muted)" stroke="none" /></g><path d="M91 3h8q3 0 3 3v3q0 3-3 3h-8q-3 0-3-3v-3q0-3 3-3z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M91 3h8q3 0 3 3v3q0 3-3 3h-8q-3 0-3-3v-3q0-3 3-3z" fill="var(--muted)" stroke="none" /></g><path d="M91 3h8q3 0 3 3v3q0 3-3 3h-8q-3 0-3-3v-3q0-3 3-3z" fill="none" /><path d="M95 23h11M95 34h11M85 43h21" fill="none" /><g class="turn-tick"><path d="M84 22l2 2 4-4" fill="none"/></g><g class="turn-tick-next"><path d="M84 33l2 2 4-4" fill="none"/></g><g class="turn-list-arm">${HELD_WING}</g><path d="M32 9l-6-3M31 18l-7 1"/>`;
const FOLDER = `<svg x="-16" y="-20" width="154" height="80" viewBox="-16 -20 154 80" overflow="hidden"><g class="turn-peek-up">${BODY}<g class="turn-peek-eyes">${OPEN_EYES}${BEAK}</g></g></svg>${WING}
${FEET}
<g transform="translate(3 3)"><path d="M22 46q0-4 4-4h20l7 8h41q4 0 4 4l-3 30q0 3-4 3H27q-4 0-4-3z" fill="var(--muted)" stroke="none" /></g><path d="M22 46q0-4 4-4h20l7 8h41q4 0 4 4l-3 30q0 3-4 3H27q-4 0-4-3z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M22 46q0-4 4-4h20l7 8h41q4 0 4 4l-3 30q0 3-4 3H27q-4 0-4-3z" fill="var(--muted)" stroke="none" /></g><path d="M22 46q0-4 4-4h20l7 8h41q4 0 4 4l-3 30q0 3-4 3H27q-4 0-4-3z" fill="none" /><path d="M23 58h72" fill="none" /><path d="M32 9l-6-3M31 18l-7 1"/>`;
const CLOCK = `<g transform="translate(-10 4)"><g class="turn-startle">${BODY}
<g class="eyes"><path d="M45.5 12c1 3 5 3 6 0M59.5 12c1 3 5 3 6 0" fill="none" stroke-width="2" /></g><g transform="translate(0 2.5)">${BEAK}
</g>${WING}
${FEET}
<g transform="translate(0 -4)"><g transform="translate(3 3)"><path d="M44 8C45-4 57-10 68-7C78-4 84 6 85 16L77 17C76 9 72 5 65 6z" fill="var(--muted)" stroke="none" /></g><path d="M44 8C45-4 57-10 68-7C78-4 84 6 85 16L77 17C76 9 72 5 65 6z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M44 8C45-4 57-10 68-7C78-4 84 6 85 16L77 17C76 9 72 5 65 6z" fill="var(--muted)" stroke="none" /></g><path d="M44 8C45-4 57-10 68-7C78-4 84 6 85 16L77 17C76 9 72 5 65 6z" fill="none" /><g transform="translate(3 3)"><path d="M42 9q12-8 25-1l-1 5q-12-6-23 1z" fill="var(--muted)" stroke="none" /></g><path d="M42 9q12-8 25-1l-1 5q-12-6-23 1z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M42 9q12-8 25-1l-1 5q-12-6-23 1z" fill="var(--muted)" stroke="none" /></g><path d="M42 9q12-8 25-1l-1 5q-12-6-23 1z" fill="none" /><g transform="translate(3 3)"><path d="M77 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--muted)" stroke="none" /></g><path d="M77 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M77 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--muted)" stroke="none" /></g><path d="M77 20a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="none" /></g></g></g><g class="turn-alarm"><g transform="translate(68 39) scale(.55)" stroke-width="5"><circle cx="60" cy="50" r="28" fill="var(--muted)" stroke="none"></circle><circle cx="58" cy="48" r="27"></circle><path d="M58 48V30M58 48l12 8"></path><path d="M58 24v3M58 69v3M31 48h3M82 48h3" stroke-width="2.2"></path><path d="M36 24c-6-3-11 0-12 5"></path><path d="M80 24c6-3 11 0 12 5"></path><path d="M44 76l-6 9M72 76l6 9"></path></g></g><g class="turn-z"><path d="M92 6h8l-8 9h8" fill="none" stroke-width="2.4" /></g><g class="turn-z-late"><path d="M106 -4h6l-6 7h6" fill="none" stroke-width="2.4" /></g>`;
const ENVELOPE = `<g class="turn-mail-catch">${BODY}
<g class="eyes"><g class="turn-mail-eyes">${OPEN_EYES}</g>
</g>${WING}
${FEET}</g>
<g class="turn-mail"><g transform="translate(20 20) rotate(-14 20 13)"><g transform="translate(3 3)"><path d="M2 3q0-3 3-3h30q3 0 3 3v20q0 3-3 3H5q-3 0-3-3z" fill="var(--muted)" stroke="none" /></g><path d="M2 3q0-3 3-3h30q3 0 3 3v20q0 3-3 3H5q-3 0-3-3z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M2 3q0-3 3-3h30q3 0 3 3v20q0 3-3 3H5q-3 0-3-3z" fill="var(--muted)" stroke="none" /></g><path d="M2 3q0-3 3-3h30q3 0 3 3v20q0 3-3 3H5q-3 0-3-3z" fill="none" /><path d="M3 2l17 14 17-14" fill="none" /></g></g><g class="turn-mail-eyes">${BEAK}</g>
<path d="M32 9l-6-3M31 18l-7 1"/><g class="turn-mail-lines"><path d="M20 66H8M26 76H12" fill="none" /></g>`;
const DIPLOMA = `${BODY}
<g class="eyes"><g class="turn-cap-eyes">${OPEN_EYES}</g>
</g><g class="turn-cap-eyes">${BEAK}</g>
${FEET}
<g class="turn-cap"><path d="M34 0l20-10 22 10-22 9z" fill="currentColor" /><path d="M45 4c4 4 14 4 19 0" fill="none" stroke-width="4" /><path d="M75 1v12M75 13l-3 6M75 13l3 6" fill="none" stroke-width="2.4" /></g><g class="turn-cap-arm"><g transform="translate(3 3)"><path d="M80 14q0-3 3-3h30q3 0 3 3v26q0 3-3 3H83q-3 0-3-3z" fill="var(--muted)" stroke="none" /></g><path d="M80 14q0-3 3-3h30q3 0 3 3v26q0 3-3 3H83q-3 0-3-3z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M80 14q0-3 3-3h30q3 0 3 3v26q0 3-3 3H83q-3 0-3-3z" fill="var(--muted)" stroke="none" /></g><path d="M80 14q0-3 3-3h30q3 0 3 3v26q0 3-3 3H83q-3 0-3-3z" fill="none" /><path d="M87 20h22M87 28h16" fill="none" /><g transform="translate(3 3)"><path d="M101 37a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--muted)" stroke="none" /></g><path d="M101 37a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M101 37a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="var(--muted)" stroke="none" /></g><path d="M101 37a5 5 0 1 0 10 0a5 5 0 1 0-10 0z" fill="none" /><path d="M103 42l-2 8 5-3 4 3-1-8" fill="none" stroke-width="2" />${HELD_WING}</g><path d="M32 9l-6-3M31 18l-7 1"/>`;
const MEGAPHONE = `<g transform="translate(12 0)"><g class="turn-breathe-in">${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${WING}
${FEET}
</g></g><g class="turn-horn"><g transform="translate(68 -8) scale(-.6 .6)" stroke-width="4.6"><path d="M26 42h14l34-16v52L40 62H26a4 4 0 0 1-4-4V46a4 4 0 0 1 4-4z" fill="var(--muted)"></path><path d="M40 42v20M34 62l4 18h10l-4-18"></path><path d="M74 26v52"></path><g class="turn-sound-near"><path d="M84 40c5 6 5 14 0 20"></path></g><g class="turn-sound-far"><path d="M92 30c9 10 9 30 0 40"></path></g></g></g><g class="spark"><path d="M90 8l6-4M92 18l8-1" fill="none" /></g>`;
const TROPHY = `<g class="turn-cup-body">${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${FEET}
<g class="turn-cup"><g transform="translate(3 3)"><path d="M80 12h30v12c0 21-30 21-30 0z" fill="var(--muted)" stroke="none" /></g><path d="M80 12h30v12c0 21-30 21-30 0z" fill="var(--background)" /><g transform="translate(3 3)"><path d="M80 12h30v12c0 21-30 21-30 0z" fill="var(--muted)" stroke="none" /></g><path d="M80 12h30v12c0 21-30 21-30 0z" fill="none" /><path d="M80 16c-10 0-10 15 4 15M110 16c10 0 10 15-4 15M95 40v9M85 52h20" fill="none" />${HELD_WING}</g></g><path d="M32 9l-6-3M31 18l-7 1"/><g class="turn-cup-glint" opacity="0"><path d="M116 -2l6-6M74 -1l-5-6M119 12l8 0" stroke-width="3"/></g>`;

/** The paper slides out of the mouthpiece through the inner canvas, which clips it (`.blower-*`). */
const BLOWER = `<g transform="translate(52 23) rotate(7)"><svg x="-90" y="-30" width="81" height="60" viewBox="-90 -30 81 60" overflow="hidden"><g transform="translate(-50 0)"><g class="blower-paper"><g transform="translate(3 3)"><path d="M0-5H60V5H0z" fill="var(--muted)" stroke="none"/></g><path d="M0-5H60V5H0z" fill="var(--muted)"/><path d="M13-5h5V5h-5zM23-5h5V5h-5zM33-5h5V5h-5zM43-5h5V5h-5zM53-5h5V5h-5z" fill="currentColor" stroke="none"/><g transform="translate(0 -5)"><g class="blower-coil" transform="scale(.8)"><g transform="translate(3 3)"><path d="M0 0A10 10 0 1 0 0 20A10 10 0 1 0 0 0z" fill="var(--muted)" stroke="none"/></g><path d="M0 0A10 10 0 1 0 0 20A10 10 0 1 0 0 0z" fill="var(--muted)"/><g transform="translate(0 10)"><g class="blower-spiral"><path d="M10 0A7.500 7.500 0 0 0-5 0A5 5 0 0 0 5 0A2.500 2.500 0 0 0 0 0" stroke-width="2.200"/></g></g></g></g></g></g></svg>
<path d="M2-2L-9-3.500V3.500L2 2z" fill="var(--muted)" stroke-width="2.400"/>
<g class="blower-sound"><path d="M-63-6l-5-3M-64 3h-6M-63 12l-5 3" stroke-width="2.400"/></g></g>`;
const PARTY_HAT = `<path d="M45 6.500C51-1 57-8 62-15C66-7 69 1 71 10C63 4 54 3 45 6.500z" fill="var(--muted)"/><path d="M53-2.500c5-1 11 1 15.500 4.500" stroke-width="2.400"/>
<path d="M62-15c-3-4-7-5-10-2M62-15c-1-5-1-7 1-10M62-15c3-4 7-5 10-2" stroke-width="2.400"/>`;
const PARTY = `<g transform="translate(19 9) scale(.92)">${BODY}
${WING}
${FEET}
${PARTY_HAT}
${BLOWER}
<g transform="translate(0 2.500)">${BEAK}</g>
<g class="eyes"><path d="M45 11.500c.8-3.600 4.400-3.600 5.400-.6M59.800 14.500c1.300-3.400 4.700-3 5.200.6" stroke-width="2.400"/></g>
<g class="spark"><path d="M84 2l5-5M90 13l7-2M88 25c4-3 5 3 9 0"/></g></g>`;

const SAD = `<g transform="translate(16 24) scale(.74)" stroke-width="3.400"><g class="turn-sigh">${BODY}
<g class="turn-look-up"><g class="eyes"><path d="M43.500 11c1.500 3 5 3 6.500 0M59.500 14.500c1 3 5 3.500 7 1" stroke-width="2.800"/></g>${BEAK}</g>
${WING}
${FEET}
<path d="M76 20c-3.500 5-4 9 0 9s3.500-4 0-9z" fill="var(--muted)" stroke-width="2.400"/></g></g>
<g class="turn-cloud"><g transform="translate(3 3)"><path d="M44 9C35 9 35-3 44-3C46-13 63-14 67-6C78-9 85 8 74 9z" fill="var(--muted)" stroke="none"/></g><path d="M44 9C35 9 35-3 44-3C46-13 63-14 67-6C78-9 85 8 74 9z"/></g>
<g class="turn-rain"><path d="M38 17l-3 7M85 15l-3 7M30 32l-3 7M91 30l-3 7" stroke-width="2.400"/></g><g class="turn-drop" opacity="0"><path d="M55 -2c-3 4-3 7 0 7s3-3 0-7z" fill="var(--muted)" stroke-width="2"/></g>`;
/** The train leaves towards a vanishing point at 170 18: every receding edge aims there. */
const STATION = `<path d="M34 90.700L54 80M62 90.800L78 80L134 42.500" stroke-width="2.400"/><path d="M30 91H67M43 85H75" stroke-width="2.200"/>
<path d="M-20 90H12L42 76.500M12 90v5"/>`;
const SUITCASE = `<g transform="translate(2.500 2.500)"><path d="M-12 57h22q4 0 4 4v18q0 4-4 4h-22q-4 0-4-4V61q0-4 4-4z" fill="var(--muted)" stroke="none"/></g><path d="M-12 57h22q4 0 4 4v18q0 4-4 4h-22q-4 0-4-4V61q0-4 4-4z"/><path d="M-6 57v-4q0-3 3-3h4q3 0 3 3v4"/><path d="M-9 57v26M7 57v26" stroke-width="2.200"/>`;
const GOODBYE = `<g transform="translate(12 14) scale(.83)" stroke-width="3.200">${STATION}
<g class="turn-depart"><g fill="var(--muted)" stroke-width="2.600"><ellipse cx="97" cy="67" rx="4.500" ry="6"/><ellipse cx="108" cy="60" rx="4" ry="5.300"/><ellipse cx="125" cy="49" rx="3" ry="4"/></g>
<path d="M88-8L136 7V40L88 70z" fill="var(--muted)"/><path d="M95 10.700L110 12.100V29.700L95 32.600zM116 12.700L128 13.900V26.200L116 28.500z" fill="var(--background)" stroke-width="2.600"/><path d="M88 48L136 30.500" stroke-width="2.200"/>
<path d="M48 72v7h10v-7M74 72v7h10v-7" fill="var(--muted)" stroke-width="2.600"/>
<path d="M42 70V-2q0-6 6-6H88V70z" fill="var(--background)" stroke="none"/><path d="M45 70V1q0-6 6-6H88V70z" fill="var(--muted)" stroke="none"/><path d="M42 70V-2q0-6 6-6H88V70z"/>
<path d="M50 70V10q0-6 6-6H75q6 0 6 6V70z" fill="var(--background)"/><path d="M39 69H90v5H39z" fill="var(--background)" stroke-width="2.600"/>
<g transform="translate(104.500 8.500) scale(-.64 .64)" stroke-width="3.800">${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${FEET}
<g class="turn-farewell">${HELD_WING}</g></g>
<path d="M45 33c-5-5-9-2-15-5 2 5-1 8 1 12 5-2 9 1 13-2z" fill="var(--background)" stroke-width="2.400"/>
</g>${SUITCASE}
<g class="turn-heart"><path d="M14 25C9 21 6 18 8 14C10 11 13 12 14 15C15 12 18 11 20 14C22 18 19 21 14 25z" fill="var(--muted)" stroke-width="2.400"/></g>
<g class="turn-smoke"><path d="M126-2C121-2 120-8 124-9C125-13 131-13 132-9M110-7C104-7 103-14 108-15C109-20 117-20 118-15" stroke-width="2.400"/></g></g>`;
const GIFT = `<g transform="translate(14 0)"><g class="turn-surprise">${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${WING}
${FEET}</g></g>
<g transform="translate(-2 2)"><g class="turn-shake"><path d="M9 58h34v24q0 3-3 3H12q-3 0-3-3z" fill="var(--background)" stroke="none"/><g transform="translate(2.500 2.500)"><path d="M9 58h34v24q0 3-3 3H12q-3 0-3-3z" fill="var(--muted)" stroke="none"/></g><path d="M9 58h34v24q0 3-3 3H12q-3 0-3-3z"/><path d="M21 46v39M31 46v39" stroke-width="2.200"/><g class="turn-lid"><path d="M8 46h36q3 0 3 3v6q0 3-3 3H8q-3 0-3-3v-6q0-3 3-3z" fill="var(--background)" stroke="none"/><g transform="translate(2.500 2.500)"><path d="M8 46h36q3 0 3 3v6q0 3-3 3H8q-3 0-3-3v-6q0-3 3-3z" fill="var(--muted)" stroke="none"/></g><path d="M8 46h36q3 0 3 3v6q0 3-3 3H8q-3 0-3-3v-6q0-3 3-3z"/><g transform="translate(2.500 2.500)"><path d="M26 45C19 45 10 41 11 34C12 28 22 32 26 45C30 32 40 28 41 34C42 41 33 45 26 45z" fill="var(--muted)" stroke="none"/></g><path d="M26 45C19 45 10 41 11 34C12 28 22 32 26 45C30 32 40 28 41 34C42 41 33 45 26 45z"/><path d="M26 45l-6 1M26 45l6 1" stroke-width="2.200"/></g></g></g>
<g class="turn-burst"><path d="M6 22l4 5M22 14v6M-4 36l6 2" stroke-width="2.400"/></g>`;
const SHIP_WAVE_BACK = `<path class="ship-wave-back" d="M4 73q7-7 14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0" stroke-width="2.200"/>`;
const SHIP_WAVES = `<g class="ship-wave"><path d="M-4 78q7-8 14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0V83Q59 101-4 83z" fill="var(--muted)" stroke="none"/><path d="M-4 78q7-8 14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0"/><path d="M20 86q5-4 10 0M54 89q5-4 10 0M88 86q5-4 10 0" stroke-width="2.200"/></g>`;
const SHIP = `<g transform="translate(2 11) scale(.84)" stroke-width="3.300">${SHIP_WAVE_BACK}<g class="ship"><path d="M99 56V-20"/><g class="ship-flag"><g class="ship-flag-tail"><path d="M141-19H150L146-.500 150 18H141z" fill="currentColor"/></g><path d="M99-19H141V18H99z" fill="currentColor"/><g transform="translate(101.06 -17.60) scale(0.09)" stroke="var(--background)" stroke-width="21"><path d="M232 176V138L212 108 190 138V166L176 178V288H130V328H302V288H250V188H424L320 8H112L8 190 112 372H322M416 224L354 330M148 116L128 150M78 206L118 268M276 62H300L350 148M320 228L302 258M370 228L344 272M74 160L130 62H224M284 118L302 148M122 186L140 216"/><path d="M148 116v.5M118 268v.5M276 62v.5M302 258v.5M344 272v.5M354 330v.5M224 62v.5M284 118v.5M140 216v.5" stroke-width="35"/></g></g>
${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${HELD_WING}
<g transform="rotate(9 56 2)"><path d="M32 8C35 0 43-3 46-8C50-15 62-15 66-7C69-2 77 0 80 8C71 4 63 3 56 3C48 3 40 4 32 8z" fill="currentColor"/><path d="M50-7l12 6M62-7l-12 6" stroke="var(--background)" stroke-width="1.800"/><circle cx="56" cy="-5.500" r="3.400" fill="var(--background)" stroke="none"/></g>
<path d="M8 48C15 55 22 57 30 57H98C105 57 110 54 115 47C115 63 107 79 94 81H36C21 79 11 65 8 48z" fill="var(--background)" stroke="none"/><g transform="translate(2.5 2.5)"><path d="M8 48C15 55 22 57 30 57H98C105 57 110 54 115 47C115 63 107 79 94 81H36C21 79 11 65 8 48z" fill="var(--muted)" stroke="none"/></g><path d="M8 48C15 55 22 57 30 57H98C105 57 110 54 115 47C115 63 107 79 94 81H36C21 79 11 65 8 48z"/><path d="M16 67H108" stroke-width="2.200"/></g>
${SHIP_WAVES}</g>`;
const BLOCKS = `<g transform="translate(-7 1)"><g transform="translate(-14 0)">${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${FEET}</g>
<g transform="translate(-7 0)"><g class="blocks-tower"><path d="M88 68h12q2 0 2 2v12q0 2-2 2h-12q-2 0-2-2v-12q0-2 2-2z" fill="var(--background)" stroke="none"/><g transform="translate(2.5 2.5)"><path d="M88 68h12q2 0 2 2v12q0 2-2 2h-12q-2 0-2-2v-12q0-2 2-2z" fill="var(--muted)" stroke="none"/></g><path d="M88 68h12q2 0 2 2v12q0 2-2 2h-12q-2 0-2-2v-12q0-2 2-2z"/><path d="M106 68h12q2 0 2 2v12q0 2-2 2h-12q-2 0-2-2v-12q0-2 2-2z" fill="var(--background)" stroke="none"/><g transform="translate(2.5 2.5)"><path d="M106 68h12q2 0 2 2v12q0 2-2 2h-12q-2 0-2-2v-12q0-2 2-2z" fill="var(--muted)" stroke="none"/></g><path d="M106 68h12q2 0 2 2v12q0 2-2 2h-12q-2 0-2-2v-12q0-2 2-2z"/><path d="M97 51h12q2 0 2 2v12q0 2-2 2h-12q-2 0-2-2v-12q0-2 2-2z" fill="var(--background)" stroke="none"/><g transform="translate(2.5 2.5)"><path d="M97 51h12q2 0 2 2v12q0 2-2 2h-12q-2 0-2-2v-12q0-2 2-2z" fill="var(--muted)" stroke="none"/></g><path d="M97 51h12q2 0 2 2v12q0 2-2 2h-12q-2 0-2-2v-12q0-2 2-2z"/><path d="M97 71.500l-5 4.500 5 4.500M109 71.500l5 4.500-5 4.500M105.500 54.500l-5 9" stroke-width="2.200"/></g></g>
<g class="blocks-roof"><g transform="rotate(-10 82 31)"><path d="M72 31L82 15L92 31z" fill="var(--background)" stroke="none"/><g transform="translate(2.5 2.5)"><path d="M72 31L82 15L92 31z" fill="var(--muted)" stroke="none"/></g><path d="M72 31L82 15L92 31z"/></g></g>
<g transform="translate(-14 0)"><g class="blocks-wing">${HELD_WING}</g></g></g>`;
/** Each creature stands on y = 0. */
const CRAB = `<path d="M-9-5l-4 5M-4-4l-1 4M4-4l1 4M9-5l4 5" stroke-width="2.200"/><g transform="translate(2.500 2.500)"><path d="M-12-20Q0-23 12-20Q16-13 8-5Q0-3-8-5Q-16-13-12-20z" fill="var(--muted)" stroke="none"/></g><path d="M-12-20Q0-23 12-20Q16-13 8-5Q0-3-8-5Q-16-13-12-20z"/><path d="M-13-14c-5-2-6-6-4-11M13-14c5-2 6-6 4-11"/><path d="M-17-25c-5-2-6-9-2-12 0 4 2 5 3.500 5 1-2 1-3 .5-5 4 3 3 10-2 12z" fill="var(--muted)" stroke-width="2.200"/><path d="M-17-25c-5-2-6-9-2-12 0 4 2 5 3.500 5 1-2 1-3 .5-5 4 3 3 10-2 12z" fill="var(--muted)" stroke-width="2.200" transform="scale(-1 1)"/><path d="M-6-22v.5M6-22v.5" stroke-width="5.500"/><path d="M-2.500-15.500q2.500 2.500 5 0" stroke-width="2"/>`;
const SCALLOP_EYES = `<path d="M-2.500-18.500v2M2.500-18.500v2" stroke-width="3"/>`;
const SCALLOP_BODY = `<g transform="translate(2.500 2.500)"><path d="M-6 0L-5-5C-10-6-15-9-14-14C-18-17-17-22-13-23C-14-28-9-31-6-29C-4-33 4-33 6-29C9-31 14-28 13-23C17-22 18-17 14-14C15-9 10-6 5-5L6 0z" fill="var(--muted)" stroke="none"/></g><path d="M-6 0L-5-5C-10-6-15-9-14-14C-18-17-17-22-13-23C-14-28-9-31-6-29C-4-33 4-33 6-29C9-31 14-28 13-23C17-22 18-17 14-14C15-9 10-6 5-5L6 0z"/><path d="M-10-20l-2-.5M-8-25l-1.500-2M8-25l1.500-2M10-20l2-.5" stroke-width="2"/><circle cx="0" cy="-16" r="7.500" fill="var(--background)" stroke-width="2.200"/><path d="M-1.500-12.500q1.500 1.200 3 0" stroke-width="1.800"/>`;
const SCALLOP = `${SCALLOP_BODY}${SCALLOP_EYES}`;
const SHRIMP_CAP = `<path d="M-10-37C-4-41 6-42 15-34" stroke-width="3"/><path d="M-3-40C-2-48 9-48 10-38" fill="var(--muted)"/>`;
const SHRIMP = `<path d="M-2-20l-7 3M-1-15l-7 4M-2-10l-6 5" stroke-width="2"/><path d="M-12-30c-6-1-9-5-9-10M-12-30c-5 1-9 0-12-3" stroke-width="2"/><g transform="translate(2.500 2.500)"><path d="M-12-30C-9-38 0-42 7-37C14-31 12-22 10-16C8-10 9-6 11-3C6-1 1-2-1-6C-3-12 1-18-1-23C-4-26-8-28-12-30z" fill="var(--muted)" stroke="none"/></g><path d="M-12-30C-9-38 0-42 7-37C14-31 12-22 10-16C8-10 9-6 11-3C6-1 1-2-1-6C-3-12 1-18-1-23C-4-26-8-28-12-30z"/><path d="M11-3l8-3-2 6-7-1" fill="var(--muted)"/><path d="M0-24c4-1 8 0 11 3M0-15c3-1 6-1 9 1" stroke-width="2"/><path d="M-6-32.500l6 1.500" stroke-width="5"/>${SHRIMP_CAP}`;
/** The line recedes to the door between two belts, so whoever waits longest is nearest and largest. */
const QUEUE = `<g transform="translate(9 0) scale(.81)" stroke-width="3.200"><g transform="translate(-2 -4) scale(.8)"><g class="turn-queue-door"><path d="M-16 40V6q0-5 5-5H1q5 0 5 5v34z" fill="var(--muted)"/><path d="M0 21v2" stroke-width="2.400"/></g></g>
<path d="M21 17q14 11 31 10M52 27q14 12 26 12" stroke-width="2"/>
<g transform="translate(21 31) scale(0.55)"><path d="M0 0V-24M-5 0H5" stroke-width="2.800"/><path d="M0-26v.5" stroke-width="6"/></g><g transform="translate(52 46) scale(0.75)"><path d="M0 0V-24M-5 0H5" stroke-width="2.800"/><path d="M0-26v.5" stroke-width="6"/></g>
<g transform="translate(15 47) scale(.48)" stroke-width="3.800"><g class="turn-queue-first">${CRAB}</g></g>
<g transform="translate(33 58) scale(.6)" stroke-width="3.400"><g class="turn-queue-second">${SCALLOP}</g></g>
<g transform="translate(58 73) scale(.8)" stroke-width="3"><g class="turn-queue-third">${SHRIMP}</g></g>
<g transform="translate(34 6) scale(.95)"><g class="turn-queue-last">${BODY}
<g class="eyes">${OPEN_EYES}
</g>${BEAK}
${WING}
${FEET}</g></g>
<path d="M-8 43q8 16 26 20M18 63q12 22 40 23" stroke-width="2.400"/>
<g transform="translate(-8 57) scale(0.55)"><path d="M0 0V-24M-5 0H5" stroke-width="2.800"/><path d="M0-26v.5" stroke-width="6"/></g><g transform="translate(18 82) scale(0.8)"><path d="M0 0V-24M-5 0H5" stroke-width="2.800"/><path d="M0-26v.5" stroke-width="6"/></g><g transform="translate(58 111) scale(1.05)"><path d="M0 0V-24M-5 0H5" stroke-width="2.800"/><path d="M0-26v.5" stroke-width="6"/></g></g>`;
/** H38: what a team does in each step of a judging queue. */
/** An outlined shape that hides what is behind it. */
const solid = (d: string) =>
  `<path d="${d}" fill="var(--background)" stroke="none"/><g transform="translate(2.5 2.5)"><path d="${d}" fill="var(--muted)" stroke="none"/></g><path d="${d}"/>`;
const BODY_MASK = BODY.slice(BODY.lastIndexOf("<path")).replace(
  "/>",
  ` fill="var(--background)" stroke="none"/>`,
);
const HAPPY_EYES = `<g class="eyes"><path d="M44.500 11c.8-3.600 4.400-3.600 5.400-.6M60.500 15.500c1.300-3.400 4.700-3 5.200.6" stroke-width="2.400"/></g>`;
const QUEUE_WAITING = `<g transform="translate(-8 2)">${BODY}
${HAPPY_EYES}${BEAK}
${FEET}
<g class="turn-snack"><g transform="translate(-2 5)">${solid("M74 21L106 7C112 15 113 27 109 37z")}<path d="M101 10C106 17 107 26 104 34" stroke-width="2.200"/><g fill="currentColor" stroke="none"><circle cx="89" cy="20" r="2.800"/><circle cx="97" cy="28" r="2.800"/><circle cx="98" cy="17" r="2.200"/></g></g>
${HELD_WING}</g><path d="M32 9l-6-3M31 18l-7 1"/></g>`;
/** A creature that hides whatever stands behind it. */
const opaque = (creature: string) =>
  `<path d="${/<path d="([^"]+)" fill="var\(--muted\)" stroke="none"/.exec(creature)?.[1]}" fill="var(--background)" stroke="none"/>${creature}`;
const QUEUE_GET_READY = `<g transform="translate(-6 23) scale(.74)" stroke-width="3.500">${BODY}
${HAPPY_EYES}${BEAK}
${FEET}
<g transform="rotate(-24 59 58)"><g class="turn-wave">${HELD_WING}</g></g>
<g class="turn-blink"><path d="M32 9l-6-3M31 18l-7 1"/></g></g>
<g transform="translate(7 87) scale(1.06)" stroke-width="2.600"><g class="turn-hop">${opaque(SCALLOP)}</g></g>
<g transform="translate(84 87) scale(1.02)"><g class="turn-hop turn-hop-second">${opaque(SHRIMP)}</g></g>
<g transform="translate(113 87) scale(.88)"><g class="turn-hop turn-hop-third">${opaque(CRAB)}</g></g>`;
const QUEUE_DOOR = `${solid("M86 84V0q0-4 4-4H116q4 0 4 4V84z")}<path d="M93 5H113V34H93zM93 44H113V75H93z" stroke-width="2.200"/><path d="M91.500 39.500v.5" stroke-width="5.500"/><path d="M78 85H128"/>
<g transform="translate(106 0) scale(-1 1)">${BODY}
<g class="turn-lids" fill="currentColor" stroke="none"><ellipse cx="49.500" cy="9.500" rx="2.300" ry="3.400" transform="rotate(14 49.500 9.500)"/><ellipse cx="61.500" cy="12.500" rx="2.300" ry="3.400" transform="rotate(14 61.500 12.500)"/></g>${BEAK}
${FEET}
<g transform="translate(1 5) rotate(-61 59 58)"><g class="turn-hush">${HELD_WING}</g></g></g>
<g class="turn-blink"><path d="M30 6l-6-3M29 15l-7 1"/></g>`;
const QUEUE_ENTER = `<g transform="translate(-5 0)"><path d="M84 85V0q0-4 4-4H108q4 0 4 4V85z" fill="var(--muted)"/><g class="turn-door">${solid("M112-4L131-12V95L112 85z")}<path d="M117 42v.5" stroke-width="5.500"/></g><path d="M76 85H112"/>
<g transform="translate(143 0) scale(-1 1)"><g class="turn-walk">${BODY_MASK}${BODY}
${HAPPY_EYES}${BEAK}
${WING}
${FEET}</g></g>
<g class="turn-blink"><path d="M22 40H8M26 52H14M20 64H4" stroke-width="2.400"/></g></g>`;
const QUEUE_PRESENTING = `<g transform="translate(-14 2)">${solid("M84-12H134q3 0 3 3V31q0 3-3 3H84q-3 0-3-3V-9q0-3 3-3z")}<path d="M109 34V50M109 50L97 85M109 50L121 85M109-12V-17"/><g stroke-width="4.500"><g class="turn-bar"><path d="M112 26V15"/></g><g class="turn-bar turn-bar-second"><path d="M120 26V6"/></g><g class="turn-bar turn-bar-third"><path d="M128 26V-3"/></g></g><path d="M89-3H103M89 5H99" stroke-width="2.400"/>
${BODY}
<g class="eyes">${OPEN_EYES}</g>${BEAK}
${FEET}
<g class="turn-point"><path d="M92 42L107 14" stroke-width="2.600"/>${HELD_WING}</g><path d="M32 9l-6-3M31 18l-7 1"/></g>`;
const QUEUE_DONE = `<g transform="translate(-6 2)">${BODY}
${OPEN_EYES}
<g class="turn-shades"><g transform="rotate(14 55 11)"><path d="M40.500 8H69.500" stroke-width="2.400"/><path d="M42.500 8H53C53 16.500 43.500 16.500 42.500 8zM57 8H67.500C66.500 16.500 57 16.500 57 8z" fill="currentColor" stroke-width="1.600"/></g></g><g transform="translate(-.5 4)">${BEAK}</g>
${FEET}
<g class="turn-cheers"><path d="M98 18L104 2L111 0" stroke-width="2.400"/>${solid("M82 16H108L104 42q0 3-3 3H89q-3 0-3-3z")}<path d="M84 25H107" stroke-width="2.200"/>
${HELD_WING}</g><g class="turn-blink"><path d="M114 14l5-4M116 23l7-1M32 9l-6-3M31 18l-7 1"/></g></g>`;

/** What she has just noticed: small lines beside her head. */
export const EMILIA_SPARK = `<path d="M32 9l-6-3M31 18l-7 1"/>`;

const CALENDAR = `${BODY}
<g class="eyes">${OPEN_EYES}</g>${BEAK}
${FEET}
${solid("M82 9h28q4 0 4 4v30q0 4-4 4H82q-4 0-4-4V13q0-4 4-4z")}<path d="M78 20h36M87 4v9M105 4v9" /><g fill="currentColor" stroke="none"><g class="turn-day-1"><circle cx="87" cy="28" r="2"/></g><g class="turn-day-2"><circle cx="96" cy="28" r="2"/></g><g class="turn-day-3"><circle cx="105" cy="28" r="2"/></g></g><g class="turn-day-mark"><path d="M100 37l3 3 6-6" stroke-width="2.400"/></g>
<g class="turn-day-arm">${HELD_WING}</g>${EMILIA_SPARK}`;

/** A lifebuoy, for the help desk. */
const HELP = `${BODY}
<g class="eyes">${OPEN_EYES}</g>${BEAK}
${FEET}
<g transform="translate(97 25)"><g class="turn-ring">${solid("M-19 0a19 19 0 1 0 38 0a19 19 0 1 0-38 0zM-8 0a8 8 0 1 1 16 0a8 8 0 1 1-16 0z")}<g fill="currentColor" stroke="none"><path d="M-5.500-18.200L-2.500-7.600h5L5.500-18.200q-5.500-1.600-11 0z"/><path d="M18.200-5.500L7.600-2.500v5L18.200 5.500q1.600-5.500 0-11z"/><path d="M-18.200-5.500L-7.600-2.500v5L-18.200 5.500q-1.600-5.500 0-11z"/><path d="M-5.500 18.200L-2.500 7.600h5L5.500 18.200q-5.500 1.600-11 0z"/></g></g></g>
<g class="turn-ring-arm">${HELD_WING}</g>${EMILIA_SPARK}`;

/** Badge on, meeting the crab. */
const CONTACTS = `<g transform="translate(-24 0)">${BODY}
${HAPPY_EYES}${BEAK}
${WING}
<path d="M49.500 27C49 34 49 38 51 42C56 38 60 33 61 26" stroke-width="2.200"/>${solid("M44 42h14q2 0 2 2v13q0 2-2 2H44q-2 0-2-2V44q0-2 2-2z")}<path d="M46.500 54.500h9" stroke-width="2.200"/><circle cx="51" cy="48.500" r="2.400" fill="currentColor" stroke="none"/>
${FEET}
${EMILIA_SPARK}</g>
<g transform="translate(96 86) scale(1.150)" stroke-width="2.440"><g class="turn-hop">${CRAB}</g></g>
<path d="M80 32c-3-6-11-3-8 3 1.500 3 5 5 8 8 3-3 6.500-5 8-8 3-6-5-9-8-3z" fill="var(--muted)" stroke-width="2.200"/>`;

/** Hard hat and hammer, for a project not started yet. */
const BUILD = `${BODY}
<g class="eyes">${OPEN_EYES}</g>${BEAK}
${FEET}
<g transform="translate(1.500 -4.500) rotate(14 57 6)">${solid("M41 5C41-12.500 73-12.500 73 5z")}<path d="M52-7.500v5.500M62-7.500v5.500" stroke-width="2.200"/>${solid("M37 2.500h40q2.500 0 2.500 2.500t-2.500 2.500H37q-2.500 0-2.500-2.500t2.500-2.500z")}</g>
<g class="turn-hammer"><g transform="rotate(12 94 34)">${solid("M91 16h6v24h-6z")}${solid("M82 4h19c6 0 9 3 11 8-4-1-7 0-9 4H82q-2 0-2-2V6q0-2 2-2z")}</g>
${HELD_WING}</g><path d="M30 14l-6-2M31 23l-7 1"/>`;

const LOCKED = `${BODY}
<g class="eyes"><g class="turn-lock-eyes">${OPEN_EYES}</g></g><g class="turn-lock-eyes">${BEAK}</g>
${FEET}
<g class="turn-lock-arm"><path d="M86 24V14c0-13 20-13 20 0v10" stroke-width="4"/>${solid("M82 22h28q4 0 4 4v18q0 4-4 4H82q-4 0-4-4V26q0-4 4-4z")}<circle cx="99" cy="32" r="3" fill="currentColor" stroke="none"/><path d="M99 33v6"/>
${HELD_WING}</g>${EMILIA_SPARK}`;

const FAVOURITE = `${BODY}
${HAPPY_EYES}${BEAK}
${FEET}
<g class="turn-raise"><g class="turn-whirl">${solid("M97 3L102.600 15.300L116 16.800L106 25.900L108.800 39.200L97 32.500L85.200 39.200L88 25.900L78 16.800L91.400 15.300z")}</g>
${HELD_WING}</g>${EMILIA_SPARK}<g class="turn-shine"><path d="M117 6l4-4M119 33l5 2" stroke-width="2.400"/></g>`;

/** Behind her own booth, for sponsors and stands. */
const STAND = `<path d="M24 0v54M100 0v54"/>
<svg x="-16" y="-20" width="154" height="76" viewBox="-16 -20 154 76" overflow="hidden"><g class="turn-counter-up"><g transform="translate(2 9)">${BODY}
<g class="eyes">${OPEN_EYES}</g>${BEAK}</g></g></svg>
${solid("M20 54h84q3 0 3 3v27q0 3-3 3H20q-3 0-3-3V57q0-3 3-3z")}<path d="M17 63h90"/><g class="turn-star"><path d="M62 70.500l1.900 3.800 4.200.6-3 3 .7 4.200-3.800-2-3.800 2 .7-4.200-3-3 4.200-.6z" fill="currentColor" stroke-width="1.200"/></g>
<g class="turn-awning">${solid("M22-14h80l8 13c0 8-13 8-14 0 0 8-14 8-14 0 0 8-13 8-13 0 0 8-14 8-14 0 0 8-13 8-13 0-1 8-14 8-14 0-1 8-14 8-14 0z")}<path d="M42-1L45-14M55-1L56-14M69-1L68-14M82-1L79-14M28-1L33-14M96-1L91-14" stroke-width="2"/></g>`;

/** Napkin on, for meals. */
const MEALS = `<g class="turn-bang-body">${BODY}
${HAPPY_EYES}${BEAK}
${FEET}
${solid("M46.500 27.500Q54 33 62 28L66 45Q54 54 43 44z")}<path d="M50 37.500l8 1.500M49 43l10 1.500" stroke-width="2"/>
<g class="turn-bang"><g transform="rotate(12 95 30)">${solid("M92.500 17h5v36h-5z")}${solid("M85-6h3.500V7h4.500V-6h4V7h4.500V-6H105V9q0 9-10 9T85 9z")}</g>
${HELD_WING}</g></g>${EMILIA_SPARK}<g class="turn-thud" opacity="0"><path d="M100 66l8 4M97 74l5 8M106 57l10 1" stroke-width="2.800"/></g>`;

/** Kept for the web; the app's onboarding goes without her. */
const HELLO = `<g class="turn-greet-hop">${BODY}
${HAPPY_EYES}${BEAK}
${FEET}
<g transform="translate(59 57) rotate(-17) scale(1.260) translate(-59 -58)" stroke-width="2.220"><g class="turn-greet">${HELD_WING}</g></g>
<g class="turn-greet-lines"><path d="M103 13q6 6 5 15M111 7q9 10 7 24" stroke-width="2.400"/></g>${EMILIA_SPARK}</g>`;

/** Phone out, reading a badge. */
const SCAN = `<g transform="translate(-8 0)">${BODY}
<g class="eyes">${OPEN_EYES}</g>${BEAK}
${FEET}
<g class="turn-aim"><g transform="rotate(12 95 27)">${solid("M85 5h20q4 0 4 4v36q0 4-4 4H85q-4 0-4-4V9q0-4 4-4z")}<path d="M92 10h6" stroke-width="2.200"/><path d="M87.500 17h5v5h-5zM97.500 17h5v5h-5zM97.500 27h5v5h-5z" stroke-width="2"/></g>
${HELD_WING}</g><g class="turn-read"><path d="M118 16q5 9 1 19M124 10q9 15 2 31" stroke-width="2.400"/></g><g class="turn-read-ok" opacity="0">${solid("M61-4a11 11 0 1 0 22 0a11 11 0 1 0-22 0z")}<path d="M66-4l4 4 8-9" stroke-width="3.200"/></g>${EMILIA_SPARK}</g>`;

const grape = (x: number, y: number) =>
  `<circle cx="${x}" cy="${y}" r="3.700" fill="var(--background)" stroke="none"/><circle cx="${x}" cy="${y}" r="3.700" fill="var(--muted)" stroke-width="2.200"/>`;
/** Eight rays around an empty middle, every other one longer. */
const firework = (x: number, y: number, size: number) =>
  `<g transform="translate(${x} ${y}) scale(${size})" stroke-width="${(2.4 / size).toFixed(3)}"><path d="M0-7V-17M0 7V17M-7 0H-17M7 0H17M5-5l5-5M-5-5l-5-5M5 5l5 5M-5 5l-5 5"/></g>`;
const NEW_YEAR_HAT = `<path d="M45 4.500C50-3 56-10 62-17C66-9 69-1 71 8C63 2 54 1 45 4.500z" fill="var(--muted)"/><path d="M53-4.500c5-1 11 1 15.500 4.500" stroke-width="2.400"/><path d="M62-17l-4-1.500M62-17l4-1.500" stroke-width="2.400"/>`;
const GLASS_FOOT = `<path d="M96 31V46M88 47.500H104" stroke-width="2.600"/>`;
/** While the next one flies to her beak the last is eaten, so there are always twelve. */
const GRAPE_IN_BEAK = `<g class="turn-grape-eaten">${grape(54.5, 23)}</g>`;
const GRAPE_IN_THE_AIR = `<g class="turn-grape" opacity="0">${grape(96, -4)}</g>`;
/** With the one in her beak, the twelve that are eaten in Spain with the bells of midnight. */
export const GRAPES_IN_GLASS: readonly (readonly [x: number, y: number])[] = [
  [92.5, -2.5],
  [99.5, -2.5],
  [85.8, 4.5],
  [92.6, 3.5],
  [99.4, 3.5],
  [106.2, 4.5],
  [84.5, 11],
  [90.3, 10.4],
  [96, 10],
  [101.7, 10.4],
  [107.5, 11],
];
const GLASS_OF_GRAPES = `${GRAPES_IN_GLASS.map(([x, y]) => grape(x, y)).join("")}${GLASS_FOOT}${solid("M80 14H112C112 26 105 32 96 32C87 32 80 26 80 14z")}`;
const NEW_YEAR = `${BODY}
${HAPPY_EYES}${BEAK}
${NEW_YEAR_HAT}
${GRAPE_IN_BEAK}
${FEET}
<g class="turn-cheers">${GLASS_OF_GRAPES}
${HELD_WING}</g>${GRAPE_IN_THE_AIR}
<g class="turn-firework">${firework(10, 12, 1)}</g><g class="turn-firework-late">${firework(122, -2, 0.7)}</g>
<g class="turn-confetti"><path d="M28 34l4 3M-6 44l1 5M22 58l5-2M118 58l4-3M80-13l3 4M124 34l1 5M34-12l-3 4M8 78l4 3M112 82l5 1" stroke-width="3"/><path d="M-4 66q3-4 5 0t5 0M116 70q3-4 5 0t5 0" stroke-width="2.200"/></g>`;

/** Hat and dark glasses, for what the others don't see. */
const INCOGNITO = `<g transform="translate(4 7) scale(.92)" stroke-width="3.050">${BODY}
<g transform="translate(-.5 2.500)"><g class="turn-spy">${BEAK}</g></g>
${WING}
${FEET}
<g class="turn-spy">${OPEN_EYES}</g><g class="turn-glasses"><g transform="rotate(16 55 9)"><path d="M38 5h34" stroke-width="2.600"/><path d="M40.500 5h11.500q.5 7.500-5.700 7.500T40.500 5zM59 5h11.500q.5 7.500-5.700 7.500T59 5z" fill="currentColor" stroke-width="1.600"/><path d="M44 7l2.500 2.500M62.500 7l2.500 2.500" stroke="var(--background)" stroke-width="1.600"/></g></g>
<g class="turn-hat"><g transform="translate(1.500 -6) rotate(14 57 6)">${solid("M43 3L45.500-11q1-5 6-3.500 5.500 2.500 11 0 5-1.500 6 3.500L71 3z")}<path d="M43.500-1.500h27" stroke-width="4.500"/>${solid("M34 3h46q2.500 0 2.500 2.500T80 8H34q-2.500 0-2.500-2.500T34 3z")}</g></g></g>`;

/** Dressed as a robot, for the bot (#1420). The screen is a hole, so her own face shows through it. */
const ROBOT_SCREEN = "M42-3H68q5 0 5 5V20q0 5-5 5H42q-5 0-5-5V2q0-5 5-5z";
const ROBOT_BOX = "M35-10H75q4 0 4 4V28q0 4-4 4H35q-4 0-4-4V-6q0-4 4-4z";
const ROBOT_SPRING = `<path d="M55-10V-12l-3-1.800 6-2.400-6-2.400 3-1.800" stroke-width="2.600"/><circle cx="55" cy="-24.500" r="4.500" fill="var(--muted)"/>`;
const ROBOT_BENT_SPRING = `<path d="M55-10v-6l5-1.500-1-5 6 .5 1-3" stroke-width="2.600"/><circle cx="69" cy="-22" r="4.500" fill="var(--muted)"/>`;
const robot = (tilt: number, face: string, spring: string, wing: string) =>
  `<g transform="translate(10 17) scale(.82)" stroke-width="3.400">${FEET}
<g transform="rotate(${tilt} 55 13)"><path d="${ROBOT_SCREEN}" fill="var(--muted)" stroke="none"/></g>
${BODY_MASK}${BODY}
${face}
${solid("M36 45L79 43Q82 43 82 46L84 71Q84 74 81 74L36 76Q33 76 33 73V48Q33 45 36 45z")}
<path d="M39 60a8 8 0 0 1 16 0z" fill="var(--background)" stroke-width="2.400"/><g class="turn-robot-needle"><path d="M47 60l3.500-5" stroke-width="2.400"/></g>
<path d="M39 68h16" stroke-width="2.400"/><circle cx="63" cy="67" r="2.600" fill="currentColor" stroke="none"/>
${wing}
<g transform="rotate(${tilt} 55 13)"><g class="turn-robot-antenna">${spring}</g>
<path d="M31 5h-3q-2 0-2 2v8q0 2 2 2h3zM79 5h3q2 0 2 2v8q0 2-2 2h-3z" fill="var(--muted)"/>
<path d="${ROBOT_BOX}${ROBOT_SCREEN}" fill="var(--background)" fill-rule="evenodd"/>
<path d="M35.500-5.500v.1M74.500-5.500v.1M35.500 27.500v.1M74.500 27.500v.1" stroke-width="3"/></g>`;
const ROBOT = `${robot(
  12,
  `<g class="eyes">${OPEN_EYES}</g>${BEAK}`,
  ROBOT_SPRING,
  `<g transform="translate(6 -2)"><g class="turn-greet">${HELD_WING}</g></g>`,
)}</g>`;
const QUESTION = `<g class="turn-lost-mark"><path d="M81 12c0-9 15-9 15-1 0 6-8 6-8 13"/><path d="M88 32v.5" stroke-width="4"/></g>`;
const PUFF = "M-5 4a4 4 0 0 1 0-8 5.500 5.500 0 0 1 10-1 4.500 4.500 0 0 1 0 9z";
const puff = (x: number, y: number, size: number) =>
  `<g transform="translate(${x} ${y}) scale(${size})" stroke-width="${(2.6 / size).toFixed(3)}"><path d="${PUFF}" fill="var(--muted)"/></g>`;
const SMOKE = `<g class="turn-robot-smoke">${puff(37, -13.5, 0.45)}${puff(28, -19.5, 0.7)}${puff(36, -30, 1)}</g>`;
/** Smoking helmet askew, antenna bent, one eye wide and one narrowed: she cannot tell a person from a bot. */
const ROBOT_CONFUSED = `${robot(
  -9,
  `<g class="turn-lost-look"><circle cx="47.500" cy="9" r="5.200" fill="var(--background)" stroke-width="2.200"/><circle cx="48.500" cy="9.500" r="2" fill="currentColor" stroke="none"/><path d="M60.500 14.500l6.500 1.500" stroke-width="3"/><g transform="translate(0 2)">${BEAK}</g></g>`,
  ROBOT_BENT_SPRING,
  `<g transform="translate(6 -2) rotate(-22 59 58)"><g class="turn-wave">${HELD_WING}</g></g>`,
)}${SMOKE}<g transform="translate(26 -14)">${QUESTION}</g><g transform="translate(-63 0) rotate(-16 88 20) scale(.8)">${QUESTION}</g><g transform="translate(63 29) rotate(14 88 20) scale(.6)" stroke-width="4">${QUESTION}</g></g>`;

/** Plug out, for what could not load. */
const UNPLUGGED = `${BODY}
<g class="eyes"><g class="turn-plug-eyes">${OPEN_EYES}</g></g><g class="turn-plug-eyes">${BEAK}</g>
${FEET}
<g class="turn-plug-arm"><path d="M99 36c5 9 17 6 15 17s-13 9-11 19 8 13 19 12"/>
<g transform="rotate(-14 97 22)">${solid("M88 14h18v11q0 9-9 9t-9-9z")}<path d="M93 14V4M101 14V4" stroke-width="3.200"/></g>
${HELD_WING}</g>${EMILIA_SPARK}<g class="turn-plug-spark" opacity="0"><path d="M111 12l7-7M116 26h11M112 39l8 5" stroke-width="3"/></g>`;

/** A key, while the app checks who is coming in. */
const KEY = `${BODY}
<g class="eyes">${OPEN_EYES}</g>${BEAK}
${FEET}
<g class="turn-key"><g transform="rotate(16 95 40)">${solid("M91.500-8h7v38h-7z")}${solid("M98.500-6h12v6h-5v4h5v6h-12z")}${solid("M82 38a13 13 0 1 0 26 0a13 13 0 1 0-26 0zM90 38a5 5 0 1 1 10 0a5 5 0 1 1-10 0z")}</g></g>
${HELD_WING}${EMILIA_SPARK}`;

const SERVER_LIGHTS = `<path d="M108 6.500v.1M114 6.500v.1" stroke-width="3.600"/>`;
const server = (y: number) =>
  `<g transform="translate(0 ${y})"><path d="M81 0h40v13H81z" fill="var(--muted)" stroke-width="2.200"/><path d="M86 6.500h12" stroke-width="2.200"/>${SERVER_LIGHTS}</g>`;
/** Sliding a server into a data centre rack. */
const RACK = `${solid("M76-10h50q4 0 4 4v88q0 4-4 4H76q-4 0-4-4V-6q0-4 4-4z")}<path d="M79-3h44v82H79z" stroke-width="2"/><path d="M80 91v-4M122 91v-4" stroke-width="4"/>
${server(0)}${server(47)}${server(63)}
<g transform="translate(-27 6) scale(.92)" stroke-width="3.050">${BODY}
<g class="turn-lost-look">${OPEN_EYES}${BEAK}</g>
${FEET}</g>
<g class="turn-rack-server"><path d="M62 24h42v14H62z" fill="var(--background)"/><path d="M68 31h13" stroke-width="2.200"/><g class="turn-rack-lights"><path d="M91 31v.1M97 31v.1" stroke-width="3.600"/></g></g>
<g transform="translate(-27 6) scale(.92)" stroke-width="3.050"><g class="turn-rack-push">${HELD_WING}</g></g>`;

/** Phone held up to a mast, for a device without a connection. */
const NO_SIGNAL = `<path d="M101 88L111 14h4L125 88" stroke-width="3"/><path d="M109 30l8 13-12 14 16 15-18 16M117 30l-8 13 12 14-16 15 18 16" stroke-width="2"/><path d="M96 88h34" stroke-width="3.200"/>${solid("M109 9a4 4 0 1 0 8 0a4 4 0 1 0-8 0z")}
<g class="turn-signal-waves"><path d="M103 1q-6 8 0 16M96-5q-10 14 0 28M123 1q6 8 0 16M130-5q10 14 0 28" stroke-width="2.600"/></g>
<g transform="translate(-34 6) scale(.92)" stroke-width="3.050">${BODY}
<g class="turn-lost-look">${OPEN_EYES}${BEAK}</g>
${FEET}
<g transform="rotate(-10 59 58)"><g class="turn-signal-reach"><g transform="rotate(16 96 20)">${solid("M88 2h16q4 0 4 4v28q0 4-4 4H88q-4 0-4-4V6q0-4 4-4z")}<path d="M91.500 14l9 9M100.500 14l-9 9" stroke-width="2.600"/></g>
${HELD_WING}</g></g></g>`;

/** Arcs on both sides of an antenna's tip. */
const waves = (x: number, y: number) =>
  `<g transform="translate(${x} ${y})"><path d="M-7-6q-4 6 0 12M-13-9q-6 9 0 18M7-6q4 6 0 12M13-9q6 9 0 18" stroke-width="2.200"/></g>`;
/** Screwdriver into a router that has lost a spring. */
const ROUTER = `<g class="turn-signal-waves">${waves(80, 23)}${waves(119, 23)}</g><path d="M72 74h60M80 75l-3 14M124 75l3 14" stroke-width="3.200"/>
<g class="turn-router-wobble"><path d="M85 56L80 24M115 56l4-32" stroke-width="3.600"/>${solid("M80 55h44q4 0 4 4v10q0 4-4 4H80q-4 0-4-4V59q0-4 4-4z")}<path d="M84 64h10" stroke-width="2.200"/><path d="M108 64v.1M114 64v.1M120 64v.1" stroke-width="3.400"/><path d="M105 55l-4-4 8-3-8-4 7-3-3-4" stroke-width="2.200"/></g>
<g transform="translate(-34 6) scale(.92)" stroke-width="3.050">${BODY}
<g class="turn-lost-look">${OPEN_EYES}${BEAK}</g>
${FEET}
<g class="turn-tinker"><g transform="rotate(33 93 33)"><path d="M108 33h29" stroke-width="3"/>${solid("M90 28h16q3 0 3 3v4q0 3-3 3H90q-3 0-3-3v-4q0-3 3-3z")}</g>
${HELD_WING}</g></g><g transform="translate(-14 32)"><g class="turn-plug-spark" opacity="0"><path d="M111 12l7-7M116 26h11M112 39l8 5" stroke-width="3"/></g></g>`;
const shivering = (creature: string, x: number, size: number) =>
  `<g transform="translate(${x} 91) scale(${size})" stroke-width="${(2.4 / size).toFixed(3)}"><g class="turn-shiver">${opaque(creature)}</g></g>`;
/** A huge angry router over her friends, who shake. */
const EVIL_ROUTER = `<g class="turn-loom"><g class="turn-signal-waves">${waves(12, -5)}${waves(108, -5)}</g><path d="M26 10L12-5M94 10l14-15" stroke-width="4.500"/><path d="M12-5v.1M108-5v.1" stroke-width="9"/>
${solid("M20 8h80q7 0 7 7v36q0 7-7 7H20q-7 0-7-7V15q0-7 7-7z")}
<path d="M30 17l22 8q-1 9-10 8-10-1-12-16zM90 17l-22 8q1 9 10 8 10-1 12-16z" fill="currentColor" stroke-width="2"/>
<path d="M34 41h52q-3 11-12 11H46q-9 0-12-11z" fill="var(--background)" stroke-width="2.600"/><path d="M39 42l5 5 5-5 5.500 5 5.500-5 5.500 5 5.500-5 5 5 5-5" stroke-width="2.200"/></g>
${shivering(SCALLOP, 26, 0.62)}${shivering(SHRIMP, 60, 0.62)}${shivering(CRAB, 95, 0.55)}`;

/** What the app cuts a drawing to: hats, trains and friends overhang the 120x90 canvas. */
export const EMILIA_BOX = { x: -16, y: -20, width: 154, height: 118 } as const;

/** Every drawing by what it shows. The situations below take their drawings from here. */
export const EMILIA_DRAWINGS = {
  lostMap: NOT_FOUND_MAP,
  lostBox: NOT_FOUND_BOX,
  binoculars: SEARCH_BINO,
  router: ROUTER,
  evilRouter: EVIL_ROUTER,
  locked: LOCKED,
  key: KEY,
  inbox: INBOX,
  list: LIST,
  folder: FOLDER,
  clock: CLOCK,
  schedule: CALENDAR,
  envelope: ENVELOPE,
  megaphone: MEGAPHONE,
  contacts: CONTACTS,
  help: HELP,
  stand: STAND,
  meals: MEALS,
  scan: SCAN,
  build: BUILD,
  favourite: FAVOURITE,
  incognito: INCOGNITO,
  robot: ROBOT,
  robotConfused: ROBOT_CONFUSED,
  rack: RACK,
  chart: QUEUE_PRESENTING,
  diploma: DIPLOMA,
  trophy: TROPHY,
  hello: HELLO,
  party: PARTY,
  newYear: NEW_YEAR,
  gift: GIFT,
  sad: SAD,
  goodbye: GOODBYE,
  done: QUEUE_DONE,
  ship: SHIP,
  blocks: BLOCKS,
  queue: QUEUE,
  queueWaiting: QUEUE_WAITING,
  queueGetReady: QUEUE_GET_READY,
  queueGoToDoor: QUEUE_DOOR,
  queueEnterNow: QUEUE_ENTER,
  lost: NOT_FOUND,
  unplugged: UNPLUGGED,
  search: SEARCH,
  noSignal: NO_SIGNAL,
};

type EmiliaDrawing = keyof typeof EMILIA_DRAWINGS;

/** What her drawings are made of, for the social pieces, which paint each part (#1420). */
export const EMILIA_PARTS = {
  body: BODY,
  heldWing: HELD_WING,
  beak: BEAK,
  feet: FEET,
  hat: NEW_YEAR_HAT,
  partyHat: PARTY_HAT,
  grapeInBeak: GRAPE_IN_BEAK,
  grapeInTheAir: GRAPE_IN_THE_AIR,
  glassOfGrapes: GLASS_OF_GRAPES,
  /** The shaded side of her neck and belly. */
  shade: `<path d="M62 24C59 33 60 42 67 47C78 50 87 57 96 68C90 70 85 69 81 68C75 76 62 78 52 74C70 72 74 62 66 54C56 45 56 32 58 25z"/>`,
} as const;

/** What some drawings bring to stand on or in, which a scene with a ground of its own replaces. */
export const EMILIA_SURROUNDINGS = {
  sea: [SHIP_WAVE_BACK, SHIP_WAVES],
  station: [STATION, SUITCASE],
} as const;

/** The strokes of a gesture around her, which are not a thing: `turn-*` as in the motions. */
export const EMILIA_STROKES = [
  "spark",
  "blower-sound",
  "turn-shine",
  "turn-burst",
  "turn-greet-lines",
] as const;

/** The luggage of the station on its own, standing on y = 87. */
export const SUITCASE_DRAWING = SUITCASE;

/** Her friends one by one, each standing on y = 0 and hiding what is behind it. */
export const FRIEND_DRAWINGS = {
  crab: opaque(CRAB),
  scallop: opaque(SCALLOP),
  shrimp: opaque(SHRIMP),
} as const;

/** What a friend takes off to wear a hat. */
export const FRIEND_PARTS = { shrimpCap: SHRIMP_CAP } as const;

/** The drawings each situation takes turns with. */
export const EMILIA_ART_NAMES = {
  lost: ["lost", "lostMap", "lostBox"],
  unplugged: ["unplugged", "robotConfused", "rack"],
  locked: ["locked"],
  key: ["key"],
  search: ["search", "binoculars"],
  inbox: ["inbox"],
  list: ["list"],
  folder: ["folder"],
  clock: ["clock"],
  schedule: ["schedule"],
  envelope: ["envelope"],
  megaphone: ["megaphone"],
  contacts: ["contacts"],
  help: ["help"],
  stand: ["stand"],
  meals: ["meals"],
  scan: ["scan"],
  build: ["build"],
  favourite: ["favourite"],
  incognito: ["incognito"],
  robot: ["robot"],
  robotConfused: ["robotConfused"],
  rack: ["rack"],
  noSignal: ["noSignal", "router", "evilRouter", "unplugged"],
  chart: ["chart"],
  diploma: ["diploma"],
  trophy: ["trophy"],
  challenges: ["trophy", "lostMap", "search"],
  hello: ["hello"],
  party: ["party"],
  newYear: ["newYear"],
  gift: ["gift"],
  sad: ["sad"],
  goodbye: ["goodbye"],
  done: ["done"],
  ship: ["ship"],
  blocks: ["blocks"],
  queue: ["queue"],
  queueWaiting: ["queueWaiting"],
  queueGetReady: ["queueGetReady"],
  queueGoToDoor: ["queueGoToDoor"],
  queueEnterNow: ["queueEnterNow"],
  queuePresenting: ["chart"],
  queueDone: ["done"],
} as const satisfies Record<string, readonly EmiliaDrawing[]>;

export type MascotArtKind = keyof typeof EMILIA_ART_NAMES;

function drawSituations<Kind extends string>(
  situations: Record<Kind, readonly EmiliaDrawing[]>,
): Record<Kind, readonly string[]> {
  const art = {} as Record<Kind, readonly string[]>;
  for (const kind in situations) art[kind] = situations[kind].map((name) => EMILIA_DRAWINGS[name]);
  return art;
}

/** One set for the web and the app: a situation is drawn the same in both. */
export const EMILIA_ART = drawSituations(EMILIA_ART_NAMES);

/** The mascot in parts, so it can walk, look and blink. Soles rest on the box's bottom edge. */
export const EMILIA_STANDING = {
  box: { x: 34, y: -4, width: 68, height: 92 },
  body: `${BODY}${WING}`,
  beak: BEAK,
  eyes: {
    open: OPEN_EYES,
    closed: `<path d="M43.5 9.5c1.5 2.5 4.5 2.5 6 0M60 15c1.5 2.5 4.5 2.5 6 0" stroke-width="2"/>`,
    /** One eye, to check whether the password is done. */
    peek: `<g fill="currentColor" stroke="none">${LEFT_EYE}</g><path d="M60 15c1.5 2.5 4.5 2.5 6 0" stroke-width="2"/>`,
  },
  /** Each swings around its hip. */
  legs: [
    { markup: `<path d="M56 75l-2 10m0 0l-8 2m8-2l6 2"/>`, hip: [56, 75] },
    { markup: `<path d="M69 75l3 9m0 0l-6 3m6-3l8 1"/>`, hip: [69, 75] },
  ],
} as const;

/**
 * Her friends in a row at her scale, each with its slice of the row so it can move on its own; `at`
 * is where it stands. Only the scallop closes its eyes: the crab's are part of its outline and the
 * shrimp wears glasses.
 */
export const EMILIA_FRIENDS = {
  height: 52,
  members: [
    { name: "crab", x: 0, width: 45, at: [22, 50.8], markup: CRAB, eyes: null },
    {
      name: "scallop",
      x: 45,
      width: 46,
      at: [68, 50.5],
      markup: SCALLOP_BODY,
      eyes: {
        open: SCALLOP_EYES,
        closed: `<path d="M-4-17.500q1.500 1.800 3 0M1-17.500q1.500 1.800 3 0" stroke-width="1.800"/>`,
      },
    },
    { name: "shrimp", x: 91, width: 47, at: [116, 50.5], markup: SHRIMP, eyes: null },
  ],
} as const;

export const SAMPLE_LOGO_SIDE = 64;

const necktie = (place: string) =>
  `<g transform="${place}" fill="currentColor" stroke-width="1"><path d="M-2 0h4l-1 3h-2z"/><path d="M-1 3.600L-2.800 11 0 14 2.800 11 1 3.600z"/></g>`;
const briefcase = (place: string) =>
  `<g transform="${place}"><path d="M-3 0v-2q0-1.600 1.600-1.600h2.800q1.600 0 1.600 1.600v2" stroke-width="1.800"/><path d="M-7.500 0h15q1.500 0 1.500 1.500v8q0 1.500-1.500 1.500h-15q-1.500 0-1.500-1.500v-8q0-1.500 1.500-1.500z" fill="var(--muted)" stroke-width="2.200"/><path d="M-9 4.500h18M0 3.500v2.200" stroke-width="1.800"/></g>`;
const BOW_TIE = `<path d="M0-5.500l-5.500-3v6zM0-5.500l5.500-3v6z" fill="currentColor" stroke-width="1.400"/>`;
const BOWLER = `<g transform="translate(0 -29.500)"><path d="M-7 0C-7.500-11 7.500-11 7 0z" fill="currentColor" stroke-width="2"/><path d="M-11 0q11 3 22 0" stroke-width="2.800"/></g>`;
/** `x`, `y` and `side` are the square of the friend's own canvas that the logo shows. */
const logo = (x: number, y: number, side: number, markup: string) =>
  `<g transform="scale(${(SAMPLE_LOGO_SIDE / side).toFixed(3)}) translate(${-x} ${-y})" stroke-width="2.400">${markup}</g>`;

/**
 * Her friends dressed for business, as the logos of made-up companies (#935): each on a square
 * canvas, for the white tile of a logo, with `shade` as its `--muted`.
 */
export const SAMPLE_LOGOS = [
  {
    name: "crab",
    shade: SAMPLE_LOGO_SHADES.crab,
    markup: logo(
      -25,
      -45,
      56,
      `${CRAB}${necktie("translate(0 -13) scale(1.050)")}${briefcase("translate(20 -10.500)")}`,
    ),
  },
  {
    name: "scallop",
    shade: SAMPLE_LOGO_SHADES.scallop,
    markup: logo(-21.5, -42.5, 46, `${SCALLOP}${BOW_TIE}${BOWLER}`),
  },
  {
    name: "shrimp",
    shade: SAMPLE_LOGO_SHADES.shrimp,
    markup: logo(
      -27.5,
      -49,
      54,
      `${SHRIMP}${necktie("translate(-6 -26.500) rotate(10) scale(1.150)")}${briefcase("translate(-15 -11.500) scale(.95)")}`,
    ),
  },
] as const;

/** The `lost` drawing where the mascot holds a map. */
export const LOST_MAP_VARIANT = 1;

/** H38: what a team's turn looks like at each step. */
export const QUEUE_ART: Record<QueueStep, MascotArtKind> = {
  waiting: "queueWaiting",
  getReady: "queueGetReady",
  goToDoor: "queueGoToDoor",
  enterNow: "queueEnterNow",
  presenting: "queuePresenting",
  done: "queueDone",
};

/** What a deployment without its own mascot draws for a missing page or record. */
export const GENERIC_LOST_ART = `<circle cx="60" cy="48" r="30" fill="var(--muted)" stroke="none"/>
<path d="M49 34c0-15 23-15 23-1 0 10-12 10-12 22"/>
<path d="M60 68v.5" stroke-width="4"/>
<path d="M96 14l4-5M102 22l7-2M24 14l-4-5"/>`;
