import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { StatsExportMenu } from "./export-menu";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/exports/statistics-export-panel", () => ({
  StatisticsExportPanel: ({ open }: { open: boolean }) => <i data-panel={open} />,
}));

// H27
it.each([
  { statistics: true, attendance: true, names: ["export", "otherExports"] },
  { statistics: true, attendance: false, names: ["export"] },
  { statistics: false, attendance: true, names: ["export"] },
  { statistics: false, attendance: false, names: [] },
])("offers what the permissions allow: $statistics, $attendance", async ({ names, ...allowed }) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<StatsExportMenu {...allowed} />));
  const buttons = [...host.querySelectorAll("button")];
  expect(buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent)).toEqual(
    names,
  );
  if (allowed.statistics) {
    await act(async () => buttons[0]?.click());
    expect(host.querySelector("[data-panel=true]")).not.toBeNull();
  }
  await act(async () => root.unmount());
  host.remove();
});
