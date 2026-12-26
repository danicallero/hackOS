// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createExport } from "../src/lab/page/export.js";
import { createTimeline } from "../src/lab/page/timeline.js";

/** @import { LabTemplate } from "../src/lab/describe.js" */

// #1420: the parts of the lab's page that keep state. The drawing itself needs a real browser.

const HTML = readFileSync("src/lab/page/index.html", "utf8");

/** @type {(event: { matches: boolean }) => void} */
let systemChanges;
let systemReduces = false;
/** @type {Map<number, (now: number) => void>} */
let waiting;

/** @param {number} now Milliseconds. */
function paint(now) {
  const callbacks = [...waiting.values()];
  waiting.clear();
  for (const callback of callbacks) callback(now);
}

/** @param {string} id */
const byId = (id) =>
  /** @type {HTMLInputElement & HTMLButtonElement & HTMLFieldSetElement} */ (
    document.getElementById(id)
  );

beforeEach(() => {
  document.documentElement.innerHTML = HTML;
  waiting = new Map();
  let last = 0;
  vi.stubGlobal("requestAnimationFrame", (/** @type {(now: number) => void} */ callback) => {
    last += 1;
    waiting.set(last, callback);
    return last;
  });
  vi.stubGlobal("cancelAnimationFrame", (/** @type {number} */ id) => waiting.delete(id));
  vi.stubGlobal("matchMedia", () => {
    const query = {
      matches: systemReduces,
      /** @param {string} _ @param {typeof systemChanges} listener */
      addEventListener(_, listener) {
        systemChanges = (event) => {
          query.matches = event.matches;
          listener(event);
        };
      },
    };
    return query;
  });
});
afterEach(() => {
  systemReduces = false;
  vi.unstubAllGlobals();
});

describe("the timeline", () => {
  /** @type {LabTemplate} */
  const notice = {
    id: "notice",
    fields: [],
    images: [],
    reveals: [],
    stillAtSeconds: 4,
    durationSeconds: 8,
  };
  const short = { ...notice, id: "short", stillAtSeconds: 1, durationSeconds: 2 };

  function open(template = notice) {
    /** @type {number[]} */
    const held = [];
    const timeline = createTimeline(30, (seconds) => held.push(seconds));
    timeline.open(template);
    timeline.setMoves(true);
    return { timeline, now: () => held.at(-1) };
  }

  it("opens held at the still, with nothing to play until there is a piece", () => {
    const { timeline, now } = open();
    expect(now()).toBe(4);
    expect(waiting.size).toBe(0);
    expect(byId("time").textContent).toBe("4.00 / 8.00 s");
    expect(byId("timeline").disabled).toBe(false);
    timeline.setMoves(null);
    expect(byId("timeline").disabled).toBe(true);
  });

  it("plays at the speed of the video, from where it is held, and loops", () => {
    const { now } = open();
    byId("play").click();
    expect(byId("play").textContent).toBe("Pause");
    paint(1000);
    paint(2000);
    expect(now()).toBe(5);
    paint(1000 + 3967);
    expect(now()).toBeCloseTo(239 / 30);
    paint(1000 + 4000);
    expect(now()).toBe(0);
    paint(1000 + 12_500);
    expect(now()).toBe(0.5);
    byId("play").click();
    expect(waiting.size).toBe(0);
    expect(now()).toBe(0.5);
  });

  it("says the moment to a screen reader when it is held, and not on every frame", () => {
    open();
    const said = () => byId("scrub").getAttribute("aria-valuetext");
    expect(said()).toBe("4.00 s");
    byId("play").click();
    paint(0);
    paint(500);
    expect(said()).toBe("Playing");
    byId("play").click();
    expect(said()).toBe("4.50 s");
  });

  it("holds the frame the slider is taken to, the last of the video at most, and goes back", () => {
    const { now } = open();
    byId("play").click();
    byId("scrub").value = "9999";
    byId("scrub").dispatchEvent(new Event("input"));
    expect(now()).toBeCloseTo(239 / 30);
    expect(waiting.size).toBe(0);
    byId("still").click();
    expect(now()).toBe(4);
  });

  it("starts another template over, playing or held like the last one", () => {
    const { timeline, now } = open();
    timeline.open(short);
    expect(now()).toBe(1);
    byId("play").click();
    paint(0);
    paint(500);
    timeline.open(notice);
    expect(now()).toBe(0);
    paint(600);
    paint(1600);
    expect(now()).toBe(1);
  });

  it("says that a piece without animation has nothing to play", () => {
    const { timeline, now } = open(short);
    byId("play").click();
    timeline.setMoves(false);
    expect(byId("timeline").hidden).toBe(true);
    expect(byId("motion-note").textContent).toContain("an MP4 shows this picture for 2 s");
    expect(waiting.size).toBe(0);
    expect(now()).toBe(1);
  });

  it("opens at the still, and says what to publish, when the system asks for less motion", () => {
    systemReduces = true;
    const { now } = open();
    expect(byId("reduced").checked).toBe(true);
    expect(byId("timeline").disabled).toBe(true);
    expect(byId("motion-note").textContent).toContain("publish the PNG");
    expect(now()).toBe(4);
    byId("reduced").click();
    byId("play").click();
    expect(waiting.size).toBe(1);
  });

  it("stops at the still when the system starts asking for it", () => {
    const { now } = open();
    byId("play").click();
    paint(0);
    paint(500);
    systemChanges({ matches: true });
    expect(waiting.size).toBe(0);
    expect(now()).toBe(4);
  });
});

describe("the export", () => {
  const piece = { request: { template: "sample" }, images: {} };
  const encoder = new TextEncoder();
  /** @type {ReadableStreamDefaultController<Uint8Array>} */
  let stream;
  /** @type {[string, RequestInit][]} */
  let calls;

  /** @param {object} line */
  const send = (line) => stream.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
  const status = () => byId("export-status").textContent;
  const formats = () =>
    [...document.querySelectorAll("#export-formats input:checked")].map(
      (box) => /** @type {HTMLInputElement} */ (box).value,
    );

  beforeEach(() => {
    calls = [];
    vi.stubGlobal("fetch", async (/** @type {string} */ path, /** @type {RequestInit} */ init) => {
      calls.push([path, init]);
      if (path !== "/api/exports") return Response.json({});
      return new Response(
        new ReadableStream({
          start(controller) {
            stream = controller;
          },
        }),
      );
    });
  });

  it("follows the format of the preview until the person chooses", () => {
    const { follow } = createExport(["square", "story"], () => piece);
    follow("square");
    expect(formats()).toEqual(["square"]);
    follow("story");
    expect(formats()).toEqual(["story"]);
    /** @type {HTMLElement} */ (document.querySelector("#export-formats input")).click();
    follow("square");
    expect(formats()).toEqual(["square", "story"]);
  });

  it("asks for nothing without a format", () => {
    createExport(["square"], () => piece);
    byId("export-start").click();
    expect(status()).toBe("Choose at least one format and a kind of file");
    expect(calls).toEqual([]);
  });

  it("shows each file, links the finished ones and cancels the rest", async () => {
    createExport(["square"], () => piece).follow("square");
    byId("export-start").click();
    byId("export-start").click();
    await vi.waitFor(() => expect(stream).toBeDefined());
    expect(calls).toHaveLength(1);
    expect(JSON.parse(String(calls[0]?.[1].body))).toEqual({
      ...piece,
      formats: ["square"],
      outputs: ["png"],
    });

    const [png, mp4] = ["a.png", "a.mp4"];
    send({ type: "opened", id: "one" });
    send({ type: "started", file: png, done: 0, total: 2 });
    const outcome = { status: "rendered", result: { bytes: 2048 } };
    send({ type: "finished", file: png, done: 1, total: 2, outcome });
    // A line can arrive in two halves.
    const line = `${JSON.stringify({ type: "started", file: mp4, done: 1, total: 2 })}\n`;
    stream.enqueue(encoder.encode(line.slice(0, 9)));
    stream.enqueue(encoder.encode(line.slice(9)));
    send({ type: "progress", file: mp4, percent: 40, done: 1, total: 2 });
    await vi.waitFor(() => expect(document.querySelector("progress")?.value).toBe(40));
    expect(status()).toBe("Exporting file 2 of 2");
    const link = document.querySelector("#export-files a");
    expect(link?.getAttribute("href")).toBe("/api/exports/one/a.png");
    expect(link?.closest("li")?.textContent).toBe("a.png2 KB");

    byId("export-cancel").focus();
    byId("export-cancel").click();
    expect(calls[1]?.[0]).toBe("/api/exports/one/cancel");
    send({ type: "finished", file: mp4, done: 2, total: 2, outcome: { status: "canceled" } });
    send({ type: "ended", status: "canceled", totals: { files: 2, rendered: 1 } });
    stream.close();
    await vi.waitFor(() => expect(byId("export-cancel").hidden).toBe(true));
    expect(status()).toBe("Canceled: 1 of 2 files ready");
    expect(document.activeElement).toBe(byId("export-start"));
    expect(document.querySelector("progress")).toBeNull();
  });
});
