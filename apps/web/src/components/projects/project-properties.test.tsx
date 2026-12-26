import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { NativeProject } from "@/lib/native-projects";
import { nativeProjects } from "@/lib/native-projects";
import { setupPropertyRows } from "@/test/property-rows";
import { ProjectProperties } from "./project-properties";

vi.mock("@/lib/native-projects", () => ({
  nativeProjects: { update: vi.fn().mockResolvedValue({}) },
  invalidateProjectReads: vi.fn(),
}));
vi.mock("@/lib/i18n", () => ({
  LOCALE_CODES: { en: "en-GB" },
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api", () => import("@/test/api-mock"));
const { dom, labels, pick, write } = setupPropertyRows();

const project = {
  id: 10,
  name: "Neural Beans",
  presentationTimingPreference: "no_preference",
  githubUrl: null,
  canEdit: true,
} as NativeProject;
const onSaved = vi.fn();
const render = (staff: boolean, canEdit = true) =>
  act(async () =>
    dom.root.render(
      <ProjectProperties project={{ ...project, canEdit }} staff={staff} onSaved={onSaved} />,
    ),
  );

describe("what a project record lets you change (H18, H21)", () => {
  it("saves a member's change through their own project", async () => {
    await render(false);
    expect(labels()).toEqual(["projectNameLabel", "workGroupTiming"]);
    await write("projectNameLabel", "Neural Espresso");
    expect(nativeProjects.update).toHaveBeenCalledWith(10, { name: "Neural Espresso" });
    expect(onSaved).toHaveBeenCalledWith({ name: "Neural Espresso" });
  });

  it("saves a staff change through the project management route", async () => {
    await render(true);
    await pick("workGroupTiming", "workGroupTimingEarly");
    expect(api.patch).toHaveBeenCalledWith("/api/repos/10", {
      presentationTimingPreference: "early",
    });
    expect(nativeProjects.update).not.toHaveBeenCalled();
  });

  it("shows nothing while the project is frozen", async () => {
    await render(false, false);
    expect(dom.container.textContent).toBe("");
  });
});
