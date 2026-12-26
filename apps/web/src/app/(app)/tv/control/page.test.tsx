import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LIVE_CONFIG } from "@/lib/tv";
import { apiFailure } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";
import TvControlPage from "./page";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const { net } = screen;
const state = (mode: string, source = "default", payload: unknown = null) => ({
  mode,
  payload,
  broadcastAt: null,
  source,
});

beforeEach(() => {
  net.reply("GET /api/tv/mode", state("rooms", "manual"));
  net.reply("GET /api/tv/config", { wifi: null, language: null });
});

const open = async () => {
  await screen.open(<TvControlPage />, [CAPABILITIES.TV_CONTROL]);
  await screen.shows(text("sourceManual"));
};

describe("choosing what every TV shows (H41, H42)", () => {
  it.each([
    ["schedule", { mode: "schedule", payload: null }],
    ["modeLive", { mode: "live", payload: DEFAULT_LIVE_CONFIG }],
  ] as const)("sends %s only when asked to show it", async (choice, sent) => {
    await open();
    await screen.click("radio", new RegExp(text(choice)));
    await screen.shows(text("tvDraftUnbroadcast"));
    expect(net.writes()).toEqual([]);

    net.reply("PATCH /api/tv/mode", state(sent.mode, "manual", sent.payload));
    await screen.click("button", text("showOnTvs"));
    await screen.shows(text("tvDisplaysUpdated"));
    expect(net.writes()).toEqual([["PATCH /api/tv/mode", sent]]);
    expect(pageText()).not.toContain(text("tvDraftUnbroadcast"));
  });

  it("goes back to the default screen", async () => {
    await open();
    net.reply("DELETE /api/tv/mode", state("schedule"));
    await screen.click("button", text("resetTvDisplay"));
    await screen.shows(text("tvDisplayReset"));
    await screen.shows(text("sourceDefault"));
    expect(net.writes()).toEqual([["DELETE /api/tv/mode", undefined]]);
  });

  it("keeps the choice marked as not shown when the TVs could not be updated", async () => {
    await open();
    net.reply("PATCH /api/tv/mode", () => apiFailure(500, "internal"));
    await screen.click("radio", new RegExp(text("schedule")));
    await screen.click("button", text("showOnTvs"));
    await screen.shows(text("toastTvContent"));
    expect(pageText()).not.toContain(text("tvDisplaysUpdated"));
    expect(pageText()).toContain(text("tvDraftUnbroadcast"));
  });

  it("is closed without permission, and reads nothing", async () => {
    await screen.open(<TvControlPage />);
    await screen.shows(text("tvControlDeniedDesc"));
    expect(net.requests("GET /api/tv/mode")).toEqual([]);
  });

  it("follows another operator's change without losing the choice being made (#1495)", async () => {
    await open();
    await screen.click("radio", new RegExp(text("schedule")));
    net.reply("GET /api/tv/mode", state("wifi", "manual"));
    await screen.until(() => expect(net.streams().length).toBeGreaterThan(0));
    act(() => net.emit(domainScope(SSE_TOPICS.TV), EVENTS.TV_MODE_CHANGED));
    await screen.until(() => expect(net.requests("GET /api/tv/mode")).toHaveLength(2));
    await screen.until(() =>
      expect(document.querySelector("[data-slot=live-bar]")?.textContent).toContain(
        text("modeWifi"),
      ),
    );
    expect(await screen.find("radio", new RegExp(text("schedule")))).toHaveProperty(
      "checked",
      true,
    );
  });
});
