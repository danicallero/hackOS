// @vitest-environment jsdom
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import SponsorFaqPage from "./page";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn(), put: vi.fn() }, ApiError: Error }));
vi.mock("@/lib/session", () => ({
  useMe: () => ({ isSponsorRep: false }),
  useCan: () => true,
}));
vi.mock("@/lib/i18n", () => {
  const t = (key: string) => key;
  return { useLocale: () => ({ t, language: "en" }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/components/common/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/components/common/multilingual-input", async () => {
  const { useState } = await import("react");
  return {
    // Stands in for the real input's per-instance writing language.
    MultilingualInput: ({ value }: { value: { en: string } }) => {
      const [mountedWith] = useState(value.en);
      return <span data-mounted-with={mountedWith}>{value.en}</span>;
    },
  };
});

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let root: Root;
let container: HTMLDivElement;

const item = (name: string) => ({
  kind: "qa",
  heading: { en: name, es: "", gl: "" },
  body: { en: name, es: "", gl: "" },
});

beforeEach(async () => {
  vi.resetAllMocks();
  vi.mocked(api.get).mockResolvedValue({ items: [item("first"), item("second")] });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<SponsorFaqPage />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

function rows() {
  return [...container.querySelectorAll("[data-mounted-with]")].map((node) => [
    node.getAttribute("data-mounted-with"),
    node.textContent,
  ]);
}

async function press(label: string, index: number) {
  const button = container.querySelectorAll<HTMLButtonElement>(`[aria-label^="${label}: "]`)[index];
  await act(async () => userEvent.setup().click(button));
}

// H58: an entry's editor state follows the entry, not its position.
describe("sponsor FAQ editor", () => {
  it("keeps each entry's state when entries are reordered", async () => {
    await press("moveDown", 0);
    expect(rows().map(([mounted]) => mounted)).toEqual(["second", "second", "first", "first"]);
    expect(rows().every(([mounted, shown]) => mounted === shown)).toBe(true);
  });

  it("keeps each entry's state when an earlier entry is removed", async () => {
    await press("remove", 0);
    expect(rows()).toEqual([
      ["second", "second"],
      ["second", "second"],
    ]);
  });
});
