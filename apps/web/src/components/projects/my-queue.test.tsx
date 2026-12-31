import { describe, expect, it, vi } from "vitest";
import { pageText, setupScreen, text } from "@/test/screen";
import { MyQueue } from "./my-queue";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const room = { id: 1, name: "Sala Ría", location: null, name_i18n: null, location_i18n: null };
const entry = (entryId: number, extra: Record<string, unknown> = {}) => ({
  entryId,
  repoId: 3,
  challengeId: entryId,
  challengeTitle: `Reto ${entryId}`,
  repoName: "Brúxula",
  status: "waiting",
  hidden: null,
  position: 40 + entryId,
  etaMinutes: 20,
  room: null,
  rooms: [room],
  ...extra,
});
const hidden = {
  hidden: { startsAt: "2027-01-10T09:00:00Z" },
  position: null,
  etaMinutes: null,
  rooms: [],
};
const opening = text("queueHiddenUntil").split("{")[0]!;
const times = (needle: string) => pageText().split(needle).length - 1;

const open = async (entries: unknown[]) => {
  screen.net.reply("GET /api/queue/me", entries);
  await screen.open(<MyQueue projectId={3} />);
  await screen.shows("Reto 1");
};

describe("a team's queue (H38)", () => {
  it("says once when the places will be shown, with no list until then", async () => {
    screen.net.reply("GET /api/queue/me", [entry(1, hidden), entry(2, hidden)]);
    await screen.open(<MyQueue projectId={3} />);
    await screen.shows(opening);
    expect(times(opening)).toBe(1);
    expect(pageText()).not.toContain("Reto 1");
    expect(pageText()).not.toContain(text("queuePositionLabel"));
    expect(pageText()).not.toContain(text("queueTourWaitingBody"));
  });

  it("keeps saying it for the rest when one is called early", async () => {
    await open([entry(1, hidden), entry(2, { status: "called", position: null, room, rooms: [] })]);
    await screen.shows("Sala Ría");
    expect(times(opening)).toBe(1);
  });

  it("still says to enter after a reload (H31)", async () => {
    await open([entry(1, { status: "called", position: null, room, rooms: [], letIn: true })]);
    await screen.shows(text("queueStepNameEnterNow"));
    expect(pageText()).not.toContain(text("queueStepNameGoToDoor"));
  });

  it("shows the place once the judging has started", async () => {
    await open([entry(1)]);
    await screen.shows("41");
    expect(times(opening)).toBe(0);
  });
});
