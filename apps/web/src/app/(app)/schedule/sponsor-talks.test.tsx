import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/lib/i18n";
import { type SponsorTalk, SponsorTalks } from "./sponsor-talks";

vi.mock("@/lib/session", () => ({
  useMe: () => null,
  useSessionContext: () => ({ can: () => false }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const talk: SponsorTalk = {
  slot: {
    id: 10,
    startsAt: "2030-05-01T10:00:00.000Z",
    endsAt: "2030-05-01T11:00:00.000Z",
    location: "Room 1",
    claimedBy: { id: 1, name: "Acme" },
  } as SponsorTalk["slot"],
  activity: {
    id: 7,
    scheduleId: 10,
    title: "Rust at scale",
    description: null,
    primaryLanguage: "en",
    titleI18n: {},
    descriptionI18n: {},
    type: "talk",
    speakers: [],
    guestSpeakers: ["Grace Guest"],
  } as unknown as SponsorTalk["activity"],
};

describe("SponsorTalks", () => {
  let node: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    node = document.createElement("div");
    root = createRoot(node);
  });
  afterEach(() => act(() => root.unmount()));

  const render = (plain: boolean) =>
    act(() =>
      root.render(
        <LocaleProvider>
          <SponsorTalks talks={[talk]} plain={plain} />
        </LocaleProvider>,
      ),
    );

  it("marks each fact with an icon", async () => {
    await render(false);
    expect(node.querySelectorAll("svg")).toHaveLength(3);
  });

  it("states the facts as text alone on a company's page (H73)", async () => {
    await render(true);
    expect(node.querySelectorAll("svg")).toHaveLength(0);
    expect(node.textContent).toContain("Room 1");
    expect(node.textContent).toContain("Grace Guest");
  });
});
