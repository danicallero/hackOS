import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { WinnerPublication } from "@/app/(app)/challenges/[id]/winner-publication";
import { TrackTiming } from "@/components/projects/track-timing";
import { apiFailure } from "@/test/network";
import { setupScreen, text } from "@/test/screen";

// #2120: Retry sends what is on screen when it is pressed, not what failed.

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const { net } = screen;

describe("failing, editing and pressing Retry", () => {
  it("saves the times written after the failure (H35)", async () => {
    const TIMING = "/api/queue/challenges/3/timing";
    net.reply(`GET ${TIMING}`, { targetSeconds: 300, preparationSeconds: 60 });
    net.reply(`PATCH ${TIMING}`, () => apiFailure(503, "unavailable"));
    await screen.open(<TrackTiming challengeId={3} />);
    await screen.click("button", text("judgingTrackTiming"));
    await screen.type(text("presentationTime"), "9");
    await screen.click("button", text("saveTrackTiming"));
    await screen.find("button", text("retry"));

    await screen.type(text("presentationTime"), "7");
    await screen.click("button", text("retry"));
    await screen.until(() => expect(net.writes()).toHaveLength(2));
    expect(net.writes().map(([, body]) => body)).toEqual([
      { targetSeconds: 540, preparationSeconds: 60 },
      { targetSeconds: 420, preparationSeconds: 60 },
    ]);
  });

  it("publishes the winners on the date chosen after the failure (H60)", async () => {
    const PUBLICATION = "/api/challenges/3/winners/publication";
    net.reply(`GET ${PUBLICATION}`, { publishAt: null, publishedAt: null });
    net.reply(`PUT ${PUBLICATION}`, () => apiFailure(503, "unavailable"));
    await screen.open(<WinnerPublication challengeId={3} />);
    const date = () => document.querySelector<HTMLInputElement>("#winner-publication-date")!;
    await screen.until(() => expect(date().disabled).toBe(false));
    const write = async (day: string) => {
      await act(async () => screen.user.clear(date()));
      await screen.press(date());
      await act(async () => screen.user.keyboard(`${day}{Tab}`));
    };
    await write("11/10/2026");
    await screen.click("button", text("saveChanges"));
    await screen.find("button", text("retry"));

    await write("20/10/2026");
    await screen.click("button", text("retry"));
    await screen.until(() => expect(net.writes()).toHaveLength(2));
    const dates = net.writes().map(([, body]) => (body as { publishAt: string }).publishAt);
    expect(dates[0]).toMatch(/^2026-10-1[01]/);
    expect(dates[1]).toMatch(/^2026-10-(19|20)/);
  });
});
