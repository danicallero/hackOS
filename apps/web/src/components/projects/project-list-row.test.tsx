import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { NativeProject } from "@/lib/native-projects";
import { ProjectListRow } from "./project-list-row";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("next/link", () => import("@/test/next-link-mock"));

it("lets the names of the team wrap instead of cutting them (H18, #1882)", () => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(
    <ProjectListRow
      href="/my-project/1"
      project={
        {
          id: 1,
          name: "Rover",
          description: "",
          template: [],
          responses: {},
          challenges: [{ id: 1, title: { en: "Best hardware" } }],
          members: ["Iria", "Xoel", "Julia", "Leo"].map((name, userId) => ({
            userId,
            name,
            status: "active",
          })),
        } as unknown as NativeProject
      }
    />,
  );
  const team = [...container.querySelectorAll("p")].find((line) =>
    line.textContent?.includes("Iria"),
  );
  expect(team?.textContent).toBe("Iria, Xoel, Julia, Leo");
  expect(team?.className).not.toMatch(/truncate|line-clamp/);
});
