import { expect, it, vi } from "vitest";
import type { NativeProject } from "@/lib/native-projects";
import { apiFailure } from "@/test/network";
import { setupScreen, text } from "@/test/screen";
import { ProjectEditor } from "./project-editor";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();

const project: NativeProject = {
  id: 7,
  name: "Project Seven",
  canEdit: true,
  description: null,
  githubUrl: null,
  demoUrl: null,
  submissionStatus: "draft",
  presentationTimingPreference: "no_preference",
  responses: { summary: "" },
  revision: 3,
  formVersion: 1,
  template: [
    {
      key: "summary",
      kind: "text",
      label: { en: "Summary", es: "Resumen", gl: "Resumo" },
      required: false,
    },
  ],
  sections: [],
  members: [],
  challenges: [],
};

it("autosaves the draft with its revision and shows a conflict without losing edits", async () => {
  const route = "PUT /api/me/projects/7/draft";
  screen.net.reply(route, () => apiFailure(409, "conflict"));

  await screen.open(<ProjectEditor project={project} />);
  await screen.type("Summary", "Our draft");

  await screen.shows(text("projectDraftConflict"));
  expect(screen.net.writes()).toEqual([
    [route, { responses: { summary: "Our draft" }, revision: 3 }],
  ]);
  expect(await screen.find("textbox", "Summary")).toHaveProperty("value", "Our draft");
});
