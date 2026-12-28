import { beforeEach, expect, it } from "vitest";
import { buildDemoContent } from "./content";
import { JudgingDemoEngine } from "./engine";
import { resolveTourStep, TOUR_STEPS } from "./tour-steps";

let engine: JudgingDemoEngine;
beforeEach(() => {
  engine = new JudgingDemoEngine(
    buildDemoContent((key) => key),
    { id: 1, name: "Uxía", surname: "Rei" },
    () => Date.parse("2030-03-01T10:00:00Z"),
  );
});

const at = (id: string) => TOUR_STEPS.findIndex((step) => step.id === id);
const from = (id: string) => TOUR_STEPS[resolveTourStep(at(id), engine.getSnapshot())]?.id;

it("waits for the person's actions and follows them", () => {
  expect(from("bringIn")).toBe("bringIn");
  engine.entryAction(1, "bring-in");
  expect(from("bringIn")).toBe("project");
  expect(from("start")).toBe("start");
  engine.entryAction(1, "start");
  expect(from("start")).toBe("timer");
  expect(from("end")).toBe("end");
  engine.entryAction(1, "complete");
  expect(from("end")).toBe("next");
});

it("ends from any step when the presentation ends early", () => {
  engine.entryAction(1, "bring-in");
  engine.entryAction(1, "start");
  engine.entryAction(1, "complete");
  expect(from("project")).toBe("next");
});

it("skips what the person did before being asked", () => {
  engine.entryAction(1, "bring-in");
  engine.entryAction(1, "start");
  expect(from("bringIn")).toBe("project");
  expect(from("start")).toBe("timer");
  engine.entryAction(1, "complete");
  expect(from("bringIn")).toBe("next");
  expect(from("welcome")).toBe("welcome");
});

it("keeps to the end once a team is finished", () => {
  engine.entryAction(1, "bring-in");
  engine.entryAction(1, "start");
  engine.entryAction(1, "complete");
  engine.entryAction(2, "bring-in");
  engine.entryAction(2, "send-back");
  expect(from("criteria")).toBe("next");
});

it("goes back when the team leaves the room", () => {
  engine.entryAction(1, "bring-in");
  engine.entryAction(1, "start");
  engine.entryAction(1, "send-back");
  expect(from("criteria")).toBe("bringIn");
});

it("goes back to the start of the presentation when another team is inside", () => {
  engine.entryAction(1, "bring-in");
  expect(from("criteria")).toBe("start");
});
