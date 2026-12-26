import type { JudgingWishState } from "@hackos/shared/judging-wish";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { NativeProject } from "@/lib/native-projects";
import { nativeProjects } from "@/lib/native-projects";
import { setupPropertyRows } from "@/test/property-rows";
import { ProjectProperties } from "./project-properties";

vi.mock("@/lib/native-projects", () => ({
  nativeProjects: { update: vi.fn().mockResolvedValue({}), get: vi.fn() },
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
    opensAt: null,
    several: false,
    allBefore: null,
    times: {
      early: { from: "2100-05-10T08:00:00Z", until: "2100-05-10T09:30:00Z" },
      middle: { from: "2100-05-10T09:30:00Z", until: "2100-05-10T11:00:00Z" },
      late: { from: "2100-05-10T11:00:00Z", until: "2100-05-10T12:30:00Z" },
    },
  },
} as NativeProject;
const waiting: JudgingWishState = {
  canEdit: false,
  drawn: false,
  opensAt: "2100-05-09T16:00:00Z",
  several: false,
  times: null,
  allBefore: null,
};
const onSaved = vi.fn();
const render = (
  staff: boolean,
  canEdit = true,
  wish = project.judgingWish,
  preference = "no_preference",
) =>
  act(async () =>
    dom.root.render(
      <ProjectProperties
        project={
          {
            ...project,
            canEdit,
            judgingWish: wish,
            presentationTimingPreference: preference,
          } as NativeProject
        }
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
    const drawn = { ...waiting, opensAt: null, drawn: true };
    await render(false, false, drawn, "late");
    expect(labels()).toEqual(["judgingWishAsked"]);
    expect(dom.container.textContent).toContain("judgingWishLate");
    expect(dom.container.querySelector('[role="combobox"]')).toBeNull();
    await render(false, false, drawn);
    expect(dom.container.textContent).toBe("");
  });

  it("says from when the team can choose, and offers it when the time comes (H20)", async () => {
    vi.useFakeTimers({ now: new Date("2100-05-09T15:59:00Z") });
    try {
      vi.mocked(nativeProjects.get).mockResolvedValue(project);
      await render(false, false, waiting);
      expect(dom.container.textContent).toContain("judgingWishOpens");
      expect(dom.container.querySelector('[role="combobox"]')).toBeNull();
      await act(async () => vi.advanceTimersByTimeAsync(59_000));
      expect(nativeProjects.get).not.toHaveBeenCalled();
      vi.mocked(nativeProjects.get).mockRejectedValueOnce(new Error("offline"));
      await act(async () => vi.advanceTimersByTimeAsync(2_000));
      expect(dom.container.querySelector('[role="combobox"]')).toBeNull();
      await act(async () => vi.advanceTimersByTimeAsync(10_000));
      expect(dom.container.querySelector('[role="combobox"]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("names the first presentation in several challenges, and says when there are few teams", async () => {
    await render(false, false, {
      ...waiting,
      canEdit: true,
      opensAt: null,
      several: true,
      allBefore: "2100-05-10T08:50:00Z",
    });
    expect(labels()).toEqual(["judgingWishFirst"]);
    expect(dom.container.textContent).toContain("judgingWishFewTeams");
    await pick("judgingWishFirst", "judgingWishLate");
    expect(nativeProjects.update).toHaveBeenCalledWith(10, {
      presentationTimingPreference: "late",
    });
  });

  it("says that the hours are for the first presentation only in several challenges", async () => {
    await render(false);
    expect(dom.container.textContent).not.toContain("judgingWishFirstOnly");
    await render(false, true, { ...(project.judgingWish as JudgingWishState), several: true });
    expect(labels()).toContain("judgingWishFirst");
    expect(dom.container.textContent).toContain("judgingWishFirstOnly");
  });

  it("shows nothing to staff who cannot edit", async () => {
    await render(true, false);
    expect(dom.container.textContent).toBe("");
  });
});
