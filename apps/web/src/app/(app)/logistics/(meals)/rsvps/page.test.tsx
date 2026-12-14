import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ held: [] as string[] }));
vi.mock("@/lib/session", () => ({ useCan: (cap: string) => session.held.includes(cap) }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/common/access-denied", () => ({ AccessDenied: () => "denied" }));
vi.mock("@/components/common/page-header", () => ({
  PageHeader: ({ title }: { title: string }) => title,
}));
vi.mock("@/components/common/page-layout", () => ({
  PageLayout: ({ children }: React.PropsWithChildren) => children,
}));
vi.mock("@/components/logistics/attendance/attendance-panel", () => ({
  AttendancePanel: ({ views }: { views: string[] }) => ` ${views.join(" ")}`,
}));

import AttendancePage from "./page";

describe("attendance page (H8, H27, H55)", () => {
  it.each([
    [["logistics:stats", "meal-plans:export"], "attendanceTab rsvp diets"],
    [["logistics:stats"], "attendanceTab rsvp"],
    [["meal-plans:export"], "attendanceTab diets"],
    [["sponsors:manage"], "denied"],
  ])("opens for %j exactly what it covers", (held, shown) => {
    session.held = held;
    expect(renderToStaticMarkup(<AttendancePage />)).toBe(shown);
  });
});
