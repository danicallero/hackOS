import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/api", () => ({ api: { get: vi.fn() } }));

import { useServerResource } from "@/hooks/use-server-resource";
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { api } from "@/lib/api";
import {
  fetchPublicApplications,
  getPublicAnnouncements,
  getPublicApplications,
  getPublicChallenges,
  getPublicEvent,
  getPublicSchedule,
  PUBLIC_APPLICATIONS_KEY,
} from "@/lib/public-content";
import { resetServerStateForTests, setServerStateIdentity } from "@/lib/server-state";

const calls = (path: string) =>
  vi.mocked(api.get).mock.calls.filter(([requested]) => requested === path).length;

describe("public feeds share one request per endpoint (#1227)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetServerStateForTests();
    setServerStateIdentity(1);
    container = document.createElement("div");
    root = createRoot(container);
    vi.mocked(api.get).mockImplementation(async (path: string) => {
      if (path === "/api/public/event") return { name: "Event", shirtSizes: ["S", "M"] };
      if (path === "/api/public/applications") return { applications: [{ id: 1 }] };
      return { items: [] };
    });
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.mocked(api.get).mockReset();
  });

  it("reads /api/public/event once for the shirt-size hook and the shared event read", async () => {
    let sizes: string[] = [];
    function Probe() {
      sizes = useShirtSizes().sizes;
      return null;
    }
    await act(async () => root.render(<Probe />));
    await getPublicEvent();
    expect(sizes).toEqual(["S", "M"]);
    expect(calls("/api/public/event")).toBe(1);
  });

  it("reads /api/public/applications once across a live reader and the shared read", async () => {
    function Probe() {
      useServerResource(PUBLIC_APPLICATIONS_KEY, fetchPublicApplications);
      return null;
    }
    await act(async () => root.render(<Probe />));
    await getPublicApplications();
    expect(calls("/api/public/applications")).toBe(1);
  });

  it("reads /api/public/challenges once for concurrent readers", async () => {
    await Promise.all([getPublicChallenges(), getPublicChallenges()]);
    expect(calls("/api/public/challenges")).toBe(1);
  });

  it("reads announcements and the schedule once for concurrent and repeated readers (#1495)", async () => {
    await Promise.all([getPublicAnnouncements(), getPublicAnnouncements()]);
    await getPublicAnnouncements();
    await Promise.all([getPublicSchedule(), getPublicSchedule()]);
    await getPublicSchedule();
    expect(calls("/api/announcements/public")).toBe(1);
    expect(calls("/api/public/activities")).toBe(1);
  });

  it("keeps every other reader off the raw endpoints", () => {
    const root = join(__dirname, "..");
    // The kiosk must always refetch fresh projections; the gallery and share card run on the server.
    const exempt = new Set([
      "lib/public-content.ts",
      "app/(public)/tv/tv-display.tsx",
      "app/(app)/gallery/page.tsx",
      "lib/share-card.ts",
    ]);
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
          const rel = relative(root, path);
          if (exempt.has(rel)) continue;
          if (
            /api\.get\b[^;]*"\/api\/(public\/(event|challenges|applications)|announcements\/public)"/.test(
              readFileSync(path, "utf8"),
            )
          )
            offenders.push(rel);
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
