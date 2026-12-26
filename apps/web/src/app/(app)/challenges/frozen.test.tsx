import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { Challenge } from "@/lib/challenges";
import { resetServerStateForTests } from "@/lib/server-state";
import { EditCard } from "./[id]/challenge-cards";

let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/challenges/1",
  useSearchParams: () => search,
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
let winners: unknown[] = [];
let submitted = 0;
beforeEach(() => {
  resetServerStateForTests();
  winners = [];
  submitted = 0;
  vi.mocked(api.get).mockImplementation((async (path: string) =>
    path.endsWith("/winners")
      ? { winners }
      : path.endsWith("/versions")
        ? { versions: [] }
        : { repos: [], total: submitted, counts: { draft: 0, submitted } }) as typeof api.get);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  search = new URLSearchParams();
  act(() => root.unmount());
  container.remove();
});

const render = (visibility: "visible" | "hidden", canAdmin = false) =>
  act(async () =>
    root.render(
      <EditCard
        challenge={challenge(visibility)}
        canAdmin={canAdmin}
        canEditTiming={false}
        canOpenQueue={false}
        showJudgingRecord={false}
        onSaved={vi.fn()}
        renderHeader={() => null}
      />,
    ),
  );
const saveBar = () => container.querySelector("[data-contextual-save-bar]");

describe("a company's published challenge (H44)", () => {
  it("reads as text in the active language, with how to change it", async () => {
    await render("visible");
    expect(container.querySelector('[data-slot="alert"]')?.textContent).toBe(
      "publicContentFrozenDesc",
    );
    expect(container.textContent).toContain("Construye un robot");
    expect(container.textContent).toContain("Kit");
    expect(container.querySelector("fieldset")).toBeNull();
    expect([...container.querySelectorAll("input, textarea")].map((f) => f.id)).toEqual([
      "challenge-observations",
    ]);
    expect(saveBar()).toBeNull();
  });

  it("stays editable before publication, with Save off until something changes", async () => {
    await render("hidden");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(saveBar()).toBeNull();
  });
});

describe("the challenge editor for a representative (H44, H45, H46)", () => {
  const tabs = () => [...container.querySelectorAll("nav a")].map((view) => view.textContent);

  it("hides Winners until there is something to award", async () => {
    await render("hidden");
    expect(tabs()).not.toContain("winnersTabLabel");
    submitted = 2;
    resetServerStateForTests();
    await act(async () => root.unmount());
    root = createRoot(container);
    await render("hidden");
    expect(tabs()).toContain("winnersTabLabel");
  });

  it("always shows Winners to staff", async () => {
    await render("hidden", true);
    expect(tabs()).toContain("winnersTabLabel");
  });

  const property = (label: string) =>
    [...container.querySelectorAll("dt")].find((dt) => dt.textContent?.startsWith(label))
      ?.nextElementSibling;

  it("explains the reveal instead of showing publication controls it cannot use", async () => {
    await render("hidden");
    expect(property("publishAtLabel")?.textContent).toBe("challengeRevealedByOrganisation");
    expect(property("colVisibility")).toBeUndefined();
    expect(property("mandatoryChallengeProperty")).toBeUndefined();
  });

  it("freezes the title with the rest of the published text", async () => {
    await render("hidden");
    expect(property("titleLabel")?.querySelector("button")).not.toBeNull();
    await render("visible");
    expect(property("titleLabel")?.querySelector("button")).toBeNull();
  });
});

describe("the challenge editor for staff (H44, H45)", () => {
  const press = (label: string, scope: ParentNode = document) =>
    act(async () =>
      [...scope.querySelectorAll<HTMLButtonElement>("button")]
        .find((b) => b.textContent === label || b.getAttribute("aria-label") === label)
        ?.click(),
    );

  it("asks before entering every project, and sends only that", async () => {
    vi.mocked(api.patch).mockResolvedValue({});
    await render("hidden", true);
    await press("mandatoryChallengeProperty: booleanNo");
    expect(api.patch).not.toHaveBeenCalled();
    const dialog = document.querySelector('[role="alertdialog"]') as HTMLElement;
    expect(dialog.textContent).toContain("hintMandatoryChallenge");
    await press("mandatoryOnAction", dialog);
    expect(api.patch).toHaveBeenCalledWith("/api/challenges/1", { mandatory: true });
  });

  it("keeps the notes being written when the record is read again", async () => {
    await render("hidden", true);
    const notes = () => container.querySelector("#challenge-observations") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
        notes(),
        "Half a note",
      );
      notes().dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(saveBar()).not.toBeNull();
    // A new object, as after saving a property.
    await render("hidden", true);
    expect(notes().value).toBe("Half a note");
  });
});
