import type { TvPulse } from "@hackos/shared/tv-pulse";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LIVE_CONFIG } from "@/lib/tv";
import { CountdownHeader } from "./countdown-header";
import { GithubView, HourlyBoard } from "./github-view";
import { LiveStage, ScheduleBlock, WifiBlock } from "./live-screen";
import { ProjectRanking } from "./tv-blocks";
import { activeAnnouncement, TvDisplay } from "./tv-display";
import { ViewTransition } from "./view-transition";

/** H18, H41, H42 */

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  getTvState: vi.fn(),
  useEventSource: vi.fn(),
  phase: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ api: { get: mocks.get } }));
vi.mock("@/lib/use-event-source", () => ({ useEventSource: mocks.useEventSource }));
vi.mock("@/hooks/use-tv-scale", () => ({
  useTvScale: () => ({ ref: { current: null }, scale: 1, portrait: false }),
}));
vi.mock("@/lib/i18n", () => {
  const locale = { language: "en", t: (key: string) => key, setLanguage: () => undefined };
  return { useLocale: () => locale };
});
vi.mock("@/lib/queue", () => ({ getAllRoomViews: async () => [] }));
vi.mock("@/lib/logistics", () => ({
  logisticsApi: { publicSchedule: async () => ({ items: [] }) },
  resolveScheduleText: () => ({}),
}));
vi.mock("@/lib/tv", async (original) => ({
  ...(await original<typeof import("@/lib/tv")>()),
  getTvState: mocks.getTvState,
  getTvVenueConfig: async () => ({ wifi: null, language: "en" }),
}));
vi.mock("@/components/common/brand", () => ({ EventLockup: () => <span /> }));
vi.mock("@/components/ui/spinner", () => ({ Spinner: () => <span /> }));
vi.mock("@/components/public/timer", () => ({
  EventPhaseDisplay: () => null,
  EventTimer: () => null,
  useEventPhase: mocks.phase,
}));
vi.mock("./marquee-text", () => ({
  MarqueeText: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock("./connections-view", () => {
  const connections = { data: { nodes: [{ id: "a" }], edges: [], totals: {} } };
  return {
    ConnectionsView: () => null,
    ConnectionsCanvas: () => <span>graph</span>,
    useTvConnections: () => connections,
  };
});

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root;
let container: HTMLDivElement;

const render = (node: React.ReactNode) => act(async () => root.render(node));
const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-03-07T12:00:00Z"));
  window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  mocks.getTvState.mockResolvedValue({ mode: "none", payload: null });
  mocks.phase.mockReturnValue({ kind: "none" });
  mocks.get.mockImplementation(async (path: string) =>
    path.startsWith("/api/public/event") ? { name: "E", timezone: "UTC" } : { items: [] },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  mocks.get.mockReset();
  mocks.getTvState.mockReset();
  mocks.useEventSource.mockReset();
});

describe("live stage", () => {
  it("keeps rotating after the first turn", async () => {
    await render(<LiveStage invalidation={0} pulse={<span>pulse</span>} />);
    const shown = () => container.querySelector('[class*="tv-view-slide"]')?.textContent ?? "";
    const seen = [shown()];
    for (let turn = 0; turn < 3; turn++) {
      await advance(14_000);
      seen.push(shown());
    }
    expect(seen[1]).not.toBe(seen[0]);
    expect(seen[2]).toBe(seen[0]);
    expect(seen[3]).toBe(seen[1]);
  });
});

function pulseWith(hoursPerBucket: number, current: number | null): TvPulse {
  const start = Date.parse("2026-03-07T00:00:00Z");
  return {
    window: { from: null, to: null },
    totals: { commits: 9, pullRequests: 0, merged: 0, activeTeams: 3 },
    current,
    buckets: Array.from({ length: 24 }, (_, i) => ({
      startsAt: new Date(start + i * hoursPerBucket * 3_600_000).toISOString(),
      commits: i === 2 ? 9 : 0,
      pullRequests: 0,
      merged: 0,
      projects: i === 5 ? 3 : 0,
    })),
  };
}

describe("hour by hour board", () => {
  it("reads active projects and the highlight from the current bucket", async () => {
    await render(<HourlyBoard pulse={pulseWith(1, 5)} timezone="UTC" />);
    expect(container.textContent).toContain("tvActiveNow3");
    const bars = container.querySelector('[aria-hidden="true"].items-end')?.children;
    const lit = [...(bars ?? [])].map((bar) => bar.innerHTML.includes("brand-yellow"));
    expect(lit.indexOf(true)).toBe(5);
    expect(lit.lastIndexOf(true)).toBe(5);
  });

  it("shows the busiest hour in the event timezone", async () => {
    await render(<HourlyBoard pulse={pulseWith(1, 5)} timezone="Asia/Tokyo" />);
    expect(container.textContent).toContain("tvBusiestHour11:00");
  });

  it("names a range when buckets are wider than an hour", async () => {
    await render(<HourlyBoard pulse={pulseWith(2, 5)} timezone="UTC" />);
    expect(container.textContent).toContain("tvBusiestSlot04:00–06:00");
    expect(container.textContent).not.toContain("tvBusiestHour");
  });
});

describe("rows sharing a name", () => {
  const twin = { name: "Twin", commits: 2, pullRequests: 0, merged: 0, delta: 1, series: [0, 2] };

  it("keys every list by id", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const people = [1, 2, 3, 4, 5].map((n) => ({ ...twin, id: `p${n}` }));
    const projects = [1, 2].map((id) => ({ ...twin, id }));
    mocks.get.mockImplementation(async (path: string) =>
      path === "/api/tv/github" ? { projects, people, challenges: [] } : pulseWith(1, 0),
    );
    await render(<ProjectRanking rows={projects} limit={2} />);
    await render(
      <GithubView
        event={{ name: "E", timezone: "UTC" } as never}
        schedule={[]}
        sponsors={[]}
        venue={null}
      />,
    );
    for (let view = 0; view < 4; view++) await advance(14_000);
    expect(errors.mock.calls.filter((call) => String(call[0]).includes("same key"))).toEqual([]);
  });
});

describe("view transition", () => {
  it("keeps the outgoing screen mounted while it leaves", async () => {
    let mounts = 0;
    function Screen({ name }: { name: string }) {
      useState(() => {
        mounts += 1;
      });
      return <p>{name}</p>;
    }
    await render(
      <ViewTransition viewKey="a">
        <Screen name="a" />
      </ViewTransition>,
    );
    const outgoing = container.querySelector("p");
    await render(
      <ViewTransition viewKey="b">
        <Screen key="b" name="b" />
      </ViewTransition>,
    );
    expect(mounts).toBe(2);
    expect(container.querySelector("[inert] p")).toBe(outgoing);
    await advance(700);
    expect(container.textContent).toBe("b");
  });
});

const notice = (window: { publishAt?: string; expiresAt?: string }) => ({
  id: 1,
  title: "Dinner",
  body: "",
  publishAt: null,
  expiresAt: null,
  screenPlacement: "fullscreen" as const,
  ...window,
});

describe("TV display freshness", () => {
  it("shows and drops a notice by its own times", () => {
    const list = [notice({ publishAt: "2026-03-07T12:01:00Z", expiresAt: "2026-03-07T12:02:00Z" })];
    const at = (time: string) => activeAnnouncement(list, "fullscreen", Date.parse(time))?.title;
    expect(at("2026-03-07T12:00:59Z")).toBeUndefined();
    expect(at("2026-03-07T12:01:00Z")).toBe("Dinner");
    expect(at("2026-03-07T12:02:00Z")).toBeUndefined();
  });

  it("picks up a notice published without any event", async () => {
    let items: unknown[] = [];
    mocks.get.mockImplementation(async (path: string) =>
      path.startsWith("/api/public/event") ? { name: "E", timezone: "UTC" } : { items },
    );
    await render(<TvDisplay />);
    items = [notice({})];
    await advance(15_000);
    expect(container.textContent).toContain("Dinner");
  });

  it("retries a failed first load until it succeeds", async () => {
    mocks.getTvState
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"));
    await render(<TvDisplay />);
    expect(container.textContent).toContain("tvReconnecting");
    await advance(10_000);
    await advance(10_000);
    expect(mocks.getTvState).toHaveBeenCalledTimes(3);
    expect(container.textContent).not.toContain("tvReconnecting");
  });

  it("refetches when the stream resyncs", async () => {
    await render(<TvDisplay />);
    const calls = mocks.getTvState.mock.calls.length;
    const options = mocks.useEventSource.mock.calls.at(-1)?.[1];
    await act(async () => options.onResync?.({ reason: "reconnect" }));
    await advance(30_000);
    expect(mocks.getTvState.mock.calls.length).toBe(calls + 1);
  });
});

describe("countdown block", () => {
  const event = { name: "E", timezone: "UTC" } as never;

  it("leaves the bar once nothing is left to count", async () => {
    await render(<CountdownHeader config={DEFAULT_LIVE_CONFIG} event={event} />);
    expect(container.innerHTML).toBe("");
  });

  it("uses the operator's label with the automatic target", async () => {
    mocks.phase.mockReturnValue({ kind: "hacking-remaining", label: "phase", target: "" });
    const config = {
      ...DEFAULT_LIVE_CONFIG,
      timer: { ...DEFAULT_LIVE_CONFIG.timer, label: "Submit by" },
    };
    await render(<CountdownHeader config={config} event={event} />);
    expect(container.textContent).toContain("Submit by");
    expect(container.textContent).not.toContain("timeRemaining");
  });
});

describe("Wi-Fi block", () => {
  it("hides the QR when the operator turns it off", async () => {
    const venue = { wifi: { ssid: "Venue", password: "secret" }, language: null };
    await render(<WifiBlock venue={venue} showPassword showQr />);
    expect(container.querySelector("svg")).not.toBeNull();
    await render(<WifiBlock venue={venue} showPassword showQr={false} />);
    expect(container.querySelector("svg")).toBeNull();
    expect(container.textContent).toContain("secret");
  });
});

describe("embedded notices", () => {
  it.each([
    "live",
    "rooms",
    "schedule",
    "sponsors",
    "wifi",
    "github",
  ])("appear on the %s screen", async (mode) => {
    mocks.getTvState.mockResolvedValue({ mode, payload: null });
    mocks.get.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/public/event")) return { name: "E", timezone: "UTC" };
      if (path === "/api/tv/github") return { projects: [], people: [], challenges: [] };
      if (path === "/api/tv/pulse") return pulseWith(1, 0);
      if (path.startsWith("/api/announcements"))
        return { items: [{ ...notice({}), screenPlacement: "embedded" }] };
      return { items: [] };
    });
    await render(<TvDisplay />);
    expect(container.querySelector("header + [role=status]")?.textContent).toContain("Dinner");
  });
});

describe("programme list", () => {
  it("marks every activity running at once and fades the finished ones", async () => {
    const at = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const item = (id: number, from: number, to: number) => ({
      id,
      title: `Activity ${id}`,
      startsAt: at(from),
      endsAt: at(to),
    });
    const schedule = [item(1, -5, 5), item(2, -3, -2), item(3, -1, 1), item(4, 2, 3)] as never;
    await render(<ScheduleBlock schedule={schedule} visible={4} timezone="UTC" grow />);
    const rows = [...container.querySelectorAll("li")];
    expect(rows.map((row) => row.className.includes("--brand-red"))).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(rows.map((row) => row.className.includes("opacity-30"))).toEqual([
      false,
      true,
      false,
      false,
    ]);
  });
});
