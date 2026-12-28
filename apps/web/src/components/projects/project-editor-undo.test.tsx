import { act, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyProjectPage from "@/app/(app)/my-project/[id]/page";
import type { NativeProject } from "@/lib/native-projects";
import { apiFailure, json, type SentRequest } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";

vi.mock("next/navigation", async () => ({
  ...(await import("@/test/navigation-mock")),
  useParams: () => ({ id: "3" }),
}));

const screen = setupScreen();
const { net } = screen;
const PROJECT = "/api/me/projects/3";

let project: NativeProject;
let setOpen: (open: boolean) => void;
function Site() {
  const [open, change] = useState(true);
  setOpen = change;
  return open ? <MyProjectPage /> : <p>Elsewhere</p>;
}
const leave = async () => {
  await act(async () => setOpen(false));
  await screen.shows("Elsewhere");
};
const comeBack = () => act(async () => setOpen(true));

const setStatus = (submissionStatus: "draft" | "submitted") => () => {
  const submitted = submissionStatus === "submitted";
  project = {
    ...project,
    submissionStatus,
    canEdit: !submitted,
    canSubmit: !submitted,
    canWithdraw: submitted,
  };
  return json({ id: 3, submissionStatus });
};

beforeEach(() => {
  project = {
    id: 3,
    name: "Rover",
    description: null,
    githubUrl: null,
    demoUrl: null,
    presentationTimingPreference: "no_preference",
    responses: { summary: "A rover" },
    revision: 1,
    formVersion: 1,
    template: [{ key: "summary", label: { en: "Summary" }, kind: "text", required: false }],
    sections: [],
    members: [],
    challenges: [],
    isMember: true,
  } as unknown as NativeProject;
  setStatus("submitted")();
  net.reply(`GET ${PROJECT}`, () => json(project));
  net.reply("GET /api/queue/me", []);
  net.reply(`POST ${PROJECT}/withdraw-submission`, setStatus("draft"));
  net.reply(`POST ${PROJECT}/submit`, setStatus("submitted"));
  net.reply(`PATCH ${PROJECT}`, ({ body }: SentRequest) => {
    project = { ...project, ...(body as object) };
    return json(project);
  });
});

describe("Undo pressed after leaving the project (#2120)", () => {
  const withdraw = async () => {
    await screen.open(<Site />);
    await screen.click("button", text("projectWithdrawCta"));
    await screen.find("button", text("undo"));
  };

  it("submits the project again and says so (H20, H21)", async () => {
    await withdraw();
    await leave();
    await screen.click("button", text("undo"));
    await screen.shows(text("projectSubmittedTitle"));
    expect(project.submissionStatus).toBe("submitted");
  });

  it("shows it submitted to whoever came back before", async () => {
    await withdraw();
    await leave();
    await comeBack();
    await screen.find("button", text("projectSubmitCta"));
    await screen.click("button", text("undo"));
    await screen.find("button", text("projectWithdrawCta"));
    expect(screen.has("button", text("projectSubmitCta"))).toBe(false);
  });

  it("says why the project could not be submitted again", async () => {
    await withdraw();
    net.reply(`POST ${PROJECT}/submit`, () => apiFailure(403, "forbidden"));
    await leave();
    await screen.click("button", text("undo"));
    await screen.shows(text("apiErrorForbidden"));
    expect(project.submissionStatus).toBe("draft");
  });

  it("shows the earlier name in the page opened since then (H18)", async () => {
    setStatus("draft")();
    await screen.open(<Site />);
    await screen.click("button", new RegExp(`^${text("projectNameLabel")}`));
    await screen.type(text("projectNameLabel"), "Lander");
    await act(async () => screen.user.keyboard("{Enter}"));
    await screen.find("button", text("undo"));
    await leave();
    await comeBack();
    await screen.shows("Lander");
    await screen.click("button", text("undo"));
    await screen.until(() => expect(pageText()).not.toContain("Lander"));
    await screen.shows("Rover");
  });
});
