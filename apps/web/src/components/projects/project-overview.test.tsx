import { describe, expect, it, vi } from "vitest";
import type { NativeProject } from "@/lib/native-projects";
import { pageText, setupScreen, text } from "@/test/screen";
import { ProjectRecord, ProjectRecordHeader } from "./project-overview";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const winnerOf = (challenge: string) => text("projectWinnerOf").replace("{challenge}", challenge);

describe("a winner's page (H60)", () => {
  it("names every prize right under the title, before either column", async () => {
    const project = {
      id: 1,
      name: "Brúxula",
      description: "Un compás para a cidade",
      challenges: [
        { id: 1, title: "Reto Un" },
        { id: 2, title: "Reto Dous" },
      ],
      winners: [
        { challengeId: 2, challengeTitle: "Reto Dous", rank: 1 },
        { challengeId: 1, challengeTitle: "Reto Un", rank: 2 },
      ],
      members: [],
      files: [],
      responses: {},
      template: [],
      sections: [],
    } as unknown as NativeProject;
    await screen.open(
      <ProjectRecord
        project={project}
        header={<ProjectRecordHeader name={project.name} back={{ href: "/gallery", label: "x" }} />}
      />,
    );
    await screen.shows(winnerOf("Reto Un"));
    const order = [winnerOf("Reto Un"), winnerOf("Reto Dous"), text("challenges"), "Un compás"];
    const places = order.map((words) => pageText().indexOf(words));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });
});
