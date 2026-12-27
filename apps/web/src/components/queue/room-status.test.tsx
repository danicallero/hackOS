import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { RoomStatus } from "@/components/queue/room-status";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

/** H29, H35 */
it("shows a paused room as a neutral state with its own icon, never as a warning", () => {
  const paused = renderToStaticMarkup(<RoomStatus status="paused" />);
  expect(paused).toContain('data-tone="neutral"');
  expect(paused).toContain("<svg");
  expect(paused).toContain("roomStatusPaused");
  const active = renderToStaticMarkup(<RoomStatus status="active" />);
  expect(active).toContain("roomStatusActive");
  expect(active).not.toContain('data-slot="status-badge"');
});
