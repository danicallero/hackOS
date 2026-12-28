import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NativeProject } from "@/lib/native-projects";
import { GalleryProjectCard } from "./gallery-project-card";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, vars?: Record<string, string>) =>
      vars ? `${key}(${Object.values(vars).join()})` : key,
    language: "en",
  }),
}));
vi.mock("@/components/common/user-avatar", () => ({ UserAvatar: () => <i data-avatar="" /> }));
vi.mock("next/link", () => import("@/test/next-link-mock"));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const member = (userId: number, name: string | null, status = "active") => ({
  userId,
  name,
  surname: name && "Pombo",
  status,
  photoUrl: null,
});

let container: HTMLDivElement;
let root: Root;
const show = (project: object, illustrated = false) =>
  act(async () =>
    root.render(
      <GalleryProjectCard
        illustrated={illustrated}
        project={
          {
            id: 1,
            name: "Rover",
            description: "",
            challenges: [],
            members: [],
            ...project,
          } as unknown as NativeProject
        }
      />,
    ),
  );
const names = () => container.querySelector("[aria-hidden=true].wrap-break-word");
const stack = () => container.querySelector("[role=img]");

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("the team on a gallery card (H18, #1882)", () => {
  it("writes the first names of a team of four in full", async () => {
    await show({
      members: [
        member(1, "Iria"),
        member(2, "María del Carmen"),
        member(3, "Julia"),
        member(4, "Leo"),
      ],
    });
    expect(names()?.textContent).toBe("Iria, María, Julia, Leo");
    expect(names()?.className).not.toMatch(/truncate|line-clamp/);
    expect(stack()?.getAttribute("aria-label")).toBe(
      "surfaceTeam: Iria Pombo, María del Carmen Pombo, Julia Pombo, Leo Pombo",
    );
  });

  it("counts the rest, after everyone who shows a name", async () => {
    await show({
      members: [
        member(1, null),
        member(2, "Iria"),
        member(3, "Xoel"),
        member(4, "Julia"),
        member(5, "Leo"),
        member(6, "Uxía", "invited"),
        member(7, "Breo"),
      ],
    });
    expect(names()?.textContent).toBe("Iria, Xoel, Julia, Leo");
    expect(stack()?.textContent).toBe("+2");
  });

  it("keeps the photo of someone who hides their name", async () => {
    await show({ members: [member(1, null), member(2, null)] });
    expect(names()?.textContent).toBe("");
    expect(container.querySelectorAll("[data-avatar]")).toHaveLength(2);
    expect(stack()?.getAttribute("aria-label")).toBe("surfaceTeam");
  });
});

describe("the lines of a gallery card (H18, H60, #1882)", () => {
  const challenge = (id: number) => ({ id, title: { en: `Challenge ${id}` } });

  it("is one link to the project", async () => {
    await show({ challenges: [challenge(1)], members: [member(1, "Iria")] });
    expect(container.querySelectorAll("a, button")).toHaveLength(1);
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/gallery/1");
  });

  it("names every challenge", async () => {
    await show({ challenges: [challenge(1), challenge(2), challenge(3)] });
    expect(container.textContent).toContain("Challenge 1, Challenge 2, Challenge 3");
    expect(container.textContent).not.toContain("projectAlsoEntered");
  });

  it("gives each prize its label, and tells apart what else the project entered", async () => {
    await show({
      challenges: [challenge(1), challenge(2), challenge(3)],
      winners: [
        { challengeId: 3, rank: 1, challengeTitle: "Third" },
        { challengeId: 1, rank: 2, challengeTitle: "First" },
      ],
    });
    expect(container.textContent).toContain(
      "projectWinnerOf(First)projectWinnerOf(Third)projectAlsoEntered(Challenge 2)",
    );
  });

  it("says nothing of other challenges when it won them all", async () => {
    await show({
      challenges: [challenge(1)],
      winners: [{ challengeId: 1, rank: 1, challengeTitle: "First" }],
    });
    expect(container.textContent).not.toContain("projectAlsoEntered");
  });

  it("keeps the room of a photo only when another project has one", async () => {
    await show({}, true);
    expect(container.querySelector(".aspect-video")).not.toBeNull();
    expect(container.querySelector("img")).toBeNull();
    await show({});
    expect(container.querySelector(".aspect-video")).toBeNull();
  });
});
