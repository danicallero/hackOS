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
  judgingWish: {
    canEdit: true,
    drawn: false,
    times: {
      early: { from: "2100-05-10T08:00:00Z", until: "2100-05-10T09:30:00Z" },
      middle: { from: "2100-05-10T09:30:00Z", until: "2100-05-10T11:00:00Z" },
      late: { from: "2100-05-10T11:00:00Z", until: "2100-05-10T12:30:00Z" },
    },
  },
} as NativeProject;
const onSaved = vi.fn();
const render = (staff: boolean, canEdit = true, wish = project.judgingWish) =>
  act(async () =>
    dom.root.render(
      <ProjectProperties
        project={{ ...project, canEdit, judgingWish: wish }}
        staff={staff}
        onSaved={onSaved}
      />,
    ),
  );

describe("what a project record lets you change (H18, H21)", () => {
  it("saves a member's change through their own project", async () => {
    await render(false);
    expect(labels()).toEqual(["projectNameLabel", "judgingWish"]);
    await write("projectNameLabel", "Neural Espresso");
    expect(nativeProjects.update).toHaveBeenCalledWith(10, { name: "Neural Espresso" });
    expect(onSaved).toHaveBeenCalledWith({ name: "Neural Espresso" });
  });

  it("saves a staff change through the project management route", async () => {
    await render(true);
    await pick("judgingWish", "judgingWishEarly, judgingWishRange");
    expect(api.patch).toHaveBeenCalledWith("/api/repos/10", {
      presentationTimingPreference: "early",
    });
    expect(nativeProjects.update).not.toHaveBeenCalled();
  });

  it("lets the team change only its judging time once the project is submitted (H20)", async () => {
    await render(false, false);
    expect(labels()).toEqual(["judgingWish"]);
    await pick("judgingWish", "judgingWishLate, judgingWishRange");
    expect(nativeProjects.update).toHaveBeenCalledWith(10, {
      presentationTimingPreference: "late",
    });
  });

  it("shows the judging time without a way to change it after the draw (H20)", async () => {
    await render(false, false, { canEdit: false, drawn: true, times: null });
    expect(labels()).toEqual(["judgingWishAsked"]);
    expect(dom.container.textContent).toContain("judgingWishNone");
    expect(dom.container.querySelector('[role="combobox"]')).toBeNull();
  });

  it("shows nothing to staff who cannot edit", async () => {
    await render(true, false);
    expect(dom.container.textContent).toBe("");
  });
});
