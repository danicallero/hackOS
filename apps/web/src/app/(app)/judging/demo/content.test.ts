import { type Question, validateAnswers } from "@hackos/shared/questions";
import { describe, expect, it } from "vitest";
import { FIELD_KINDS, type TemplateField } from "@/lib/applications";
import type { ProjectDefinition } from "@/lib/native-projects";
import { buildDemoContent, buildDemoProject } from "./content";

const t = (key: string) => key;
const ORIGIN = "https://hackos.test";

function definition(template: Partial<TemplateField>[]): ProjectDefinition {
  return { template, sections: [], version: 1 } as unknown as ProjectDefinition;
}

describe("buildDemoProject", () => {
  it("answers every kind of question the form can have", () => {
    const template = FIELD_KINDS.map((kind) => ({
      key: kind,
      kind,
      label: { en: kind, es: kind, gl: kind },
      options: [
        { value: "a", label: { en: "A", es: "A", gl: "A" } },
        { value: "b", label: { en: "B", es: "B", gl: "B" } },
      ],
    }));
    const project = buildDemoProject(1, definition(template), t, ORIGIN);
    for (const kind of FIELD_KINDS) {
      if (kind === "file" || kind === "images")
        expect(project?.files?.some((file) => file.fieldKey === kind)).toBe(true);
      else expect(project?.responses?.[kind], kind).toBeDefined();
    }
    expect(project?.files?.every((file) => file.url.startsWith(`${ORIGIN}/judging-demo/`))).toBe(
      true,
    );
  });

  it("follows the restrictions of a question", () => {
    const project = buildDemoProject(
      1,
      definition([
        { key: "site", kind: "text", validation: { text_condition: "url" } },
        { key: "link", kind: "text", judging_link: true },
        { key: "short", kind: "textarea", validation: { max_length: 5 } },
        { key: "score", kind: "number", validation: { min: 2, max: 2 } },
        { key: "shot", kind: "file", allowed_file_types: [".png"] },
      ]),
      t,
      ORIGIN,
    );
    expect(project?.responses).toMatchObject({
      site: expect.stringMatching(/^https:\/\//),
      link: expect.stringMatching(/^https:\/\//),
      score: 2,
    });
    expect(String(project?.responses?.short)).toHaveLength(5);
    expect(project?.files?.[0]?.mimeType).toBe("image/png");
  });

  it("describes the project when the event's form has no questions", () => {
    const project = buildDemoProject(1, definition([]), t, ORIGIN);
    expect(project).toMatchObject({ responses: {}, files: [] });
    expect(project?.description).toBe("judgingDemoOrballoDescription");
  });

  it("knows no project outside the demo", () => {
    expect(buildDemoProject(999, definition([]), t, ORIGIN)).toBeNull();
  });
});

it("answers any judging form for the evaluated team", () => {
  const base = { label: { en: "Q", es: "Q", gl: "Q" }, required: true };
  const options = [{ value: "a", label: base.label }];
  const panel: Question[] = [
    { ...base, key: "scale", kind: "scale", min: 1, max: 5 },
    { ...base, key: "integer", kind: "integer", max: -5 },
    { ...base, key: "float", kind: "float", min: 0.2, max: 0.8 },
    { ...base, key: "boolean", kind: "boolean" },
    { ...base, key: "single", kind: "single_choice", options },
    { ...base, key: "multi", kind: "multi_choice", options },
    { ...base, key: "short", kind: "short_text", maxLength: 5 },
    { ...base, key: "long", kind: "long_text", maxLength: 5000 },
  ];
  for (const content of [buildDemoContent(t), buildDemoContent(t, { questions: panel })]) {
    const scores = content.teams.find((team) => team.evaluated)?.evaluated?.scores ?? {};
    expect(validateAnswers(content.panel, scores, { requireAll: content.panel === panel })).toEqual(
      [],
    );
  }
});

it("gives every queued team a project", () => {
  for (const team of buildDemoContent(t).teams)
    expect(buildDemoProject(team.repoId, definition([]), t, ORIGIN)?.name).toBe(team.name);
});
