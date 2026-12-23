import { byId } from "./ask.js";

/** @import { LabTemplate } from "../describe.js" */

/**
 * The moment of the piece in sight, counted in frames of the exported video, so every place
 * of the slider is a picture the MP4 has.
 * @param {number} framesPerSecond
 * @param {(seconds: number) => void} holdAt
 */
export function createTimeline(framesPerSecond, holdAt) {
  const controls = byId("timeline", HTMLFieldSetElement);
  const play = byId("play", HTMLButtonElement);
  const scrub = byId("scrub", HTMLInputElement);
  const time = byId("time", HTMLElement);
  const still = byId("still", HTMLButtonElement);
  const reduced = byId("reduced", HTMLInputElement);
  const note = byId("motion-note", HTMLElement);
  const quiet = matchMedia("(prefers-reduced-motion: reduce)");

  /** @type {LabTemplate | null} */
  let template = null;
  /** @type {boolean | null} Null while there is no piece in sight. */
  let moves = null;
  let frame = 0;
  let ticking = 0;

  /** @param {number} seconds */
  const toFrame = (seconds) => Math.round(seconds * framesPerSecond);
  const secondsNow = () => frame / framesPerSecond;

  function drawMoment() {
    scrub.value = String(frame);
    time.textContent = `${secondsNow().toFixed(2)} / ${template?.durationSeconds.toFixed(2)} s`;
    holdAt(secondsNow());
  }

  /** What changes between playing and held; apart, so nothing is announced on every frame. */
  function drawState() {
    play.textContent = ticking ? "Pause" : "Play";
    scrub.setAttribute("aria-valuetext", ticking ? "Playing" : `${secondsNow().toFixed(2)} s`);
  }

  /** @param {number} next */
  function hold(next) {
    cancelAnimationFrame(ticking);
    ticking = 0;
    frame = next;
    drawMoment();
    drawState();
  }

  function start() {
    const total = toFrame(template?.durationSeconds ?? 0);
    const from = frame;
    /** @type {number | null} */
    let startedAt = null;
    /** @param {number} now */
    function tick(now) {
      ticking = requestAnimationFrame(tick);
      startedAt ??= now;
      const next = (from + Math.floor(((now - startedAt) * framesPerSecond) / 1000)) % total;
      if (next === frame) return;
      frame = next;
      drawMoment();
    }
    ticking = requestAnimationFrame(tick);
    drawState();
  }

  const holdStill = () => hold(toFrame(template?.stillAtSeconds ?? 0));

  function drawControls() {
    const isStill = moves === false;
    controls.hidden = isStill;
    controls.disabled = moves === null || reduced.checked;
    reduced.disabled = isStill;
    if (isStill) {
      note.textContent = `Nothing moves in this piece: an MP4 shows this picture for ${template?.durationSeconds} s.`;
    } else {
      note.textContent = reduced.checked
        ? "This is the PNG. An MP4 plays for everyone, so publish the PNG for people who avoid motion."
        : "";
    }
  }

  function reduce() {
    if (reduced.checked && template) holdStill();
    drawControls();
  }

  play.addEventListener("click", () => (ticking ? hold(frame) : start()));
  scrub.addEventListener("input", () => hold(Number(scrub.value)));
  still.addEventListener("click", holdStill);
  reduced.addEventListener("change", reduce);
  quiet.addEventListener("change", () => {
    reduced.checked = quiet.matches;
    reduce();
  });
  reduced.checked = quiet.matches;
  drawControls();

  return {
    /**
     * Another template: from its start if the last one was playing, held at its still if not.
     * @param {LabTemplate} next
     */
    open(next) {
      const playing = ticking !== 0;
      template = next;
      const total = toFrame(next.durationSeconds);
      scrub.max = String(total - 1);
      controls.style.setProperty("--still", String(toFrame(next.stillAtSeconds) / (total - 1)));
      still.textContent = `Still (${next.stillAtSeconds} s)`;
      holdStill();
      if (!playing) return;
      hold(0);
      start();
    },
    /**
     * Whether the piece in sight has any animation; null when there is none in sight.
     * @param {boolean | null} next
     */
    setMoves(next) {
      moves = next;
      if (moves === false) holdStill();
      drawControls();
    },
  };
}
