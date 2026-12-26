import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { describe, expect, it, vi } from "vitest";
import type { QueueGroup } from "@/lib/queue";
import { setupScreen, text } from "@/test/screen";
import { QueuesPanel } from "./queues-panel";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const queue = (id: number, evaluatedTeams: number, totalTeams: number) =>
  ({
    id,
    enterpriseId: 4,
    enterpriseName: "Faro Labs",
    displayName: `Queue ${id}`,
    maxInWaitingArea: 2,
    presentationSeconds: 300,
    preparationSeconds: 60,
    challenges: [{ id, title: `Queue ${id}`, presentationSeconds: 300, preparationSeconds: 60 }],
    rooms: [],
    // Without the withdrawn and disqualified teams, which the desk keeps in its total.
    teams: Math.max(0, totalTeams - 2),
    evaluatedTeams,
    totalTeams,
    shared: false,
    evaluationStarted: evaluatedTeams > 0,
  }) as unknown as QueueGroup;

describe("how far each queue has got (H40, H46)", () => {
  const screen = setupScreen();
  const cells = (width: number) =>
    width === 390
      ? [...document.querySelectorAll("dt")]
          .filter((term) => term.textContent === text("queueTeams"))
          .map((term) => term.nextElementSibling as HTMLElement)
      : [...document.querySelectorAll("tbody tr")].map(
          (row) => row.querySelectorAll("th, td")[2] as HTMLElement,
        );
  const seen = (cell: HTMLElement) =>
    (cell.querySelector("[aria-hidden]") ?? cell).textContent?.trim();
  const spoken = (cell: HTMLElement) => {
    const copy = cell.cloneNode(true) as HTMLElement;
    for (const hidden of copy.querySelectorAll("[aria-hidden]")) hidden.remove();
    return copy.textContent;
  };

  it.each([
    ["phone", 390],
    ["desktop", 1200],
  ])("shows evaluated out of total, in words for a screen reader, on a %s", async (_, width) => {
    const wide = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
    screen.net.reply("GET /api/queue/groups", {
      groups: [queue(1, 3, 12), queue(2, 0, 12), queue(3, 0, 0)],
    });
    await screen.open(<QueuesPanel canAdmin={false} revision={0} />, [CAPABILITIES.QUEUE_ADMIN]);
    await screen.shows("Queue 3");
    expect(cells(width).map(seen)).toEqual(["3/12", "0/12", "0"]);
    expect(cells(width).map(spoken)).toEqual(["3 of 12 evaluated", "0 of 12 evaluated", "0"]);
    wide.mockRestore();
  });

  it("moves when a team is evaluated, and keeps the list if that reading fails", async () => {
    const wide = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
    screen.net.reply("GET /api/queue/groups", { groups: [queue(1, 3, 12)] });
    await screen.open(<QueuesPanel canAdmin={false} revision={0} />, [CAPABILITIES.QUEUE_ADMIN]);
    await screen.shows("3/12");
    await screen.until(() => expect(screen.net.streams().length).toBeGreaterThan(0));
    screen.net.reply("GET /api/queue/groups", { groups: [queue(1, 4, 12)] });
    screen.net.emit(REALTIME_SCOPES.QUEUE, EVENTS.QUEUE_ENTRY_CHANGED);
    await screen.shows("4/12");
    screen.net.reply("GET /api/queue/groups", () => new Response("{}", { status: 500 }));
    screen.net.emit(REALTIME_SCOPES.QUEUE, EVENTS.QUEUE_ENTRY_CHANGED);
    await screen.shows("Something went wrong on our side");
    expect(cells(1200).map(seen)).toEqual(["4/12"]);
    wide.mockRestore();
  });
});
