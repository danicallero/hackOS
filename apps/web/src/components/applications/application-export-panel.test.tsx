import { getByRole, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApplicationExportPanel } from "./application-export-panel";

const mocks = vi.hoisted(() => ({
  download: undefined as undefined | ((value: Headers) => void),
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ language: "en", t: (key: string) => key }),
  pickText: (text: Record<string, string>) => text.en,
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(async () => ({
      profile: [{ key: "email", label: { en: "Email", es: "Email", gl: "Email" } }],
      metadata: [],
      applications: [],
    })),
  },
  apiDownload: vi.fn(() => new Promise<Headers>((resolve) => (mocks.download = resolve))),
  parseExportFailures: () => null,
}));

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  vi.unstubAllGlobals();
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

const spinner = () => container.querySelector("[data-slot=button-spinner]");

it("spins the trigger while the export is being built, even after the panel closes", async () => {
  const seen: boolean[] = [];
  await act(async () =>
    root.render(
      <ApplicationExportPanel
        applicationId={1}
        open
        onOpenChange={() => undefined}
        onExportingChange={(exporting) => seen.push(exporting)}
        trigger={({ exporting }) => <button type="button">{exporting ? "busy" : "idle"}</button>}
      />,
    ),
  );
  await waitFor(() => expect(getByRole(document.body, "button", { name: "export" })).toBeTruthy());
  const submit = getByRole(document.body, "button", { name: "export" }) as HTMLButtonElement;
  await waitFor(() => expect(submit.disabled).toBe(false));
  expect(container.textContent).toContain("idle");

  await act(async () => userEvent.click(submit));
  expect(container.textContent).toContain("busy");
  expect(seen.at(-1)).toBe(true);

  await act(async () => mocks.download?.(new Headers()));
  expect(container.textContent).toContain("idle");
  expect(seen.at(-1)).toBe(false);
  expect(spinner()).toBeNull();
});
