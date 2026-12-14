import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Challenge } from "@/lib/challenges";
import { EditCard } from "./[id]/challenge-cards";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/challenges/1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/i18n", () => {
  const value = { t: (key: string) => key, language: "es" };
  return { LOCALE_CODES: { es: "es-ES" }, useLocale: () => value };
});
vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {},
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const challenge = (visibility: "visible" | "hidden"): Challenge =>
  ({
    id: 1,
    title: "Robots",
    title_i18n: null,
    description: "Build a robot",
    description_i18n: { en: "Build a robot", es: "Construye un robot", gl: "" },
    criteria: "",
    criteria_i18n: null,
    prizes: [{ name: "Kit", link: null }],
    observations: "",
    judging_panel_criteria: [],
    visibility,
    available_from: null,
    enterprise: null,
  }) as unknown as Challenge;

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (visibility: "visible" | "hidden") =>
  act(async () =>
    root.render(
      <EditCard
        challenge={challenge(visibility)}
        canAdmin={false}
        canEditTiming={false}
        onSaved={vi.fn()}
        renderHeader={() => null}
      />,
    ),
  );
const save = () => container.querySelector<HTMLButtonElement>('button[type="submit"]')!;

describe("a company's published challenge (H44)", () => {
  it("reads as text in the active language, with how to change it", async () => {
    await render("visible");
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("publicContentFrozenDesc");
    expect(container.textContent).toContain("Construye un robot");
    expect(container.textContent).toContain("Kit");
    expect(container.querySelector("fieldset")).toBeNull();
    // The notes to the organisation are the only field left on this tab.
    expect(
      [...container.querySelectorAll('[role="tabpanel"] :is(input, textarea)')].map((f) => f.id),
    ).toEqual(["challenge-observations"]);
    expect(save().disabled).toBe(true);
  });

  it("stays editable before publication, with Save off until something changes", async () => {
    await render("hidden");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(save().disabled).toBe(true);
  });
});
