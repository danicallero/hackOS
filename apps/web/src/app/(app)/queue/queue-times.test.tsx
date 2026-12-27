import { CAPABILITIES } from "@hackos/shared/capabilities";
import { describe, expect, it, vi } from "vitest";
import type { QueueGroup } from "@/lib/queue";
import { setupScreen, text } from "@/test/screen";
import { QueueChallenges, QueueTimes } from "./queues/[id]/queue-times";
import { QueuesPanel } from "./queues-panel";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const own = { id: 1, title: "Open data", presentationSeconds: 450, preparationSeconds: 60 };
const long = { id: 2, title: "Smart harbour", presentationSeconds: 600, preparationSeconds: 60 };
const short = { id: 3, title: "Clean energy", presentationSeconds: 300, preparationSeconds: 180 };
const queue = (challenges: QueueGroup["challenges"], patch: Partial<QueueGroup>) =>
  ({
    id: challenges[0].id,
    enterpriseId: 4,
    enterpriseName: "Faro Labs",
    displayName: challenges[0].title,
    maxInWaitingArea: 2,
    challenges,
    rooms: [],
    teams: 12,
    evaluatedTeams: 0,
    totalTeams: 12,
    shared: challenges.length > 1,
    evaluationStarted: false,
    ...patch,
  }) as QueueGroup;
const single = queue([own], { presentationSeconds: 450, preparationSeconds: 60 });
const shared = queue([long, short], {
  displayName: "Harbour and energy",
  presentationSeconds: 300,
  preparationSeconds: 180,
});

describe("the times of a queue (H39, H46)", () => {
  const screen = setupScreen();
  /** The values beside each name, in the order of the page. */
  const values = (name: string) =>
    [...document.querySelectorAll("dt")]
      .filter((term) => term.textContent?.startsWith(name))
      .map((term) => term.nextElementSibling?.textContent);

  it("shows both of every queue in the list, as the API applies them", async () => {
    const wide = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
    screen.net.reply("GET /api/queue/groups", { groups: [single, shared] });
    await screen.open(<QueuesPanel />, [CAPABILITIES.SPONSORS_MANAGE]);
    await screen.shows("Harbour and energy");
    const cells = [...document.querySelectorAll("tr")].map((row) =>
      [...row.querySelectorAll("th, td")].slice(3, 5).map((cell) => cell.textContent),
    );
    expect(cells).toEqual([
      [text("presentationTime"), text("preparationTime")],
      ["7.5 min", "1 min"],
      ["5 min", "3 min"],
    ]);
    wide.mockRestore();
  });

  it("names the company, and the challenges of a shared queue, under each queue", async () => {
    screen.net.reply("GET /api/queue/groups", { groups: [single, shared] });
    await screen.open(<QueuesPanel />, [CAPABILITIES.SPONSORS_MANAGE]);
    await screen.shows("Faro Labs (Smart harbour, Clean energy)");
    expect(screen.has("heading", "Faro Labs")).toBe(false);
  });

  it("edits both on the page of a queue with one challenge", async () => {
    const timing = {
      targetSeconds: 450,
      preparationSeconds: 60,
      target_minutes: "7.5",
      estimated_cycle_minutes: "9",
      sample_count: "0",
      observed_presentation_minutes: null,
      observed_preparation_minutes: null,
    };
    screen.net.reply("GET /api/queue/challenges/1/timing", timing);
    screen.net.reply("PATCH /api/queue/challenges/1/timing", { saved: true });
    const onSaved = vi.fn();
    await screen.open(<QueueTimes queue={single} onSaved={onSaved} />);
    expect(screen.has("button", `${text("presentationTime")}: 7.5 min`)).toBe(true);
    await screen.click("button", `${text("preparationTime")}: 1 min`);
    await screen.until(() =>
      expect(document.querySelector<HTMLInputElement>("#track-preparation")?.value).toBe("1"),
    );
    await screen.type(text("preparationTime"), "2.5");
    await screen.click("button", text("saveTrackTiming"));
    await screen.until(() => expect(onSaved).toHaveBeenCalled());
    expect(screen.net.writes()).toEqual([
      ["PATCH /api/queue/challenges/1/timing", { targetSeconds: 450, preparationSeconds: 150 }],
    ]);
  });

  it("only shows what a shared queue applies, and edits each of its challenges", async () => {
    await screen.open(
      <>
        <QueueChallenges challenges={shared.challenges} shared onSaved={() => {}} />
        <QueueTimes queue={shared} onSaved={() => {}} />
      </>,
    );
    expect(values(text("presentationTime"))).toEqual(["10 min", "5 min", "5 min"]);
    expect(values(text("preparationTime"))).toEqual(["1 min", "3 min", "3 min"]);
    expect(screen.has("button", new RegExp(`^${text("presentationTime")}:`))).toBe(false);
    for (const { title } of shared.challenges)
      expect(screen.has("button", text("judgingTrackTimingOf", { challenge: title }))).toBe(true);
  });
});
