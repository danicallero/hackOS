import { describe, expect, it } from "vitest";
import {
  applicantTimeline,
  applicationStatusLabel,
  availableApplicationWorkspaces,
  defaultApplicationWorkspace,
  generatedFieldKey,
  statusesForWorkspace,
} from "@/lib/application-workflow";
import type { ResponseRow } from "@/lib/applications";
import { pickText, type Translate } from "@/lib/i18n";
import { type SaveState, saveStateLabel } from "@/lib/save-state";
import type { Language } from "@/lib/types";

const translate: Translate = (key) => key;
const row = (id: number, status: string): ResponseRow => ({
  id,
  user_id: id,
  name: `Applicant ${id}`,
  email: `applicant${id}@example.test`,
  shirt_size: null,
  food_intolerances: [],
  food_intolerance_notes: null,
  status,
  responses: {},
  staff_notes: null,
  submitted_at: "2026-07-17T10:00:00.000Z",
  decision_sent_at: null,
  confirmation_expires_at: null,
  confirmed_at: null,
  declined_at: null,
  avg_score: null,
  review_count: 0,
  reviews: [],
});

describe("application capability workspaces", () => {
  it("never gives publication workspaces to a reviewer without decision capability", () => {
    expect(availableApplicationWorkspaces({ manage: false, review: true, decide: false })).toEqual([
      "review",
      "waitlist",
    ]);
  });

  it("adds outbox and sent without removing review", () => {
    expect(availableApplicationWorkspaces({ manage: true, review: true, decide: true })).toEqual([
      "builder",
      "review",
      "waitlist",
      "outbox",
      "sent",
    ]);
  });

  it("supports a decision-only account without inventing a role switch", () => {
    expect(availableApplicationWorkspaces({ manage: false, review: false, decide: true })).toEqual([
      "outbox",
      "sent",
    ]);
    expect(defaultApplicationWorkspace({ manage: false, review: false, decide: true })).toBe(
      "outbox",
    );
  });

  it("does not expose a workspace when no application capability is granted", () => {
    expect(defaultApplicationWorkspace({ manage: false, review: false, decide: false })).toBeNull();
  });
});

describe("application lifecycle presentation", () => {
  const rows = [
    row(1, "review"),
    row(2, "accepted_internal"),
    row(3, "accepted"),
    row(4, "confirmed"),
    row(5, "declined"),
    row(6, "expired"),
  ];

  it("keeps unsent internal decisions in the outbox and every communicated status in sent", () => {
    expect(
      rows
        .filter((item) => statusesForWorkspace("outbox").includes(item.status))
        .map((item) => item.id),
    ).toEqual([2]);
    expect(
      rows
        .filter((item) => statusesForWorkspace("sent").includes(item.status))
        .map((item) => item.id),
    ).toEqual([3, 4, 5, 6]);
    expect(applicationStatusLabel("accepted_internal", translate)).toBe("acceptedInternalOnly");
    expect(applicationStatusLabel("accepted", translate)).toBe("acceptanceSent");
  });

  it("separates waitlisted responses from review", () => {
    const withWaitlist = [...rows, row(7, "waitlist")];
    expect(
      withWaitlist
        .filter((item) => statusesForWorkspace("review").includes(item.status))
        .map((item) => item.id),
    ).toEqual([1]);
    expect(
      withWaitlist
        .filter((item) => statusesForWorkspace("waitlist").includes(item.status))
        .map((item) => item.id),
    ).toEqual([7]);
    expect(
      withWaitlist
        .filter((item) => statusesForWorkspace("sent").includes(item.status))
        .map((item) => item.id),
    ).not.toContain(7);
    expect(applicationStatusLabel("waitlist", translate)).toBe("waitlist");
  });

  it("names an unsent reject-and-return apart from a final rejection", () => {
    expect(applicationStatusLabel("rejected_internal", translate)).toBe("rejectedInternalOnly");
    expect(applicationStatusLabel("rejected_internal", translate, true)).toBe(
      "rejectedForResubmission",
    );
    expect(applicationStatusLabel("rejected", translate, true)).toBe("rejectionSent");
  });

  it("exposes every persistent save state", () => {
    expect(
      ["saved", "saving", "unsaved", "error"].map((state) =>
        saveStateLabel(state as SaveState, translate),
      ),
    ).toEqual(["saved", "saveStateSaving", "unsavedChanges", "saveStateError"]);
  });

  it.each([
    ["draft", ["current", "upcoming", "upcoming"]],
    ["review", ["done", "current", "upcoming"]],
    ["waitlist", ["done", "current", "upcoming"]],
    ["rejected", ["done", "ended", "upcoming"]],
    ["accepted", ["done", "done", "current"]],
    ["confirmed", ["done", "done", "done"]],
    ["declined", ["done", "done", "ended"]],
    ["expired", ["done", "done", "ended"]],
  ])("places a %s application on its step (H12, H14, H15)", (status, expected) => {
    const { application, review, place } = applicantTimeline(status);
    expect([application, review, place]).toEqual(expected);
  });
});

describe("progressive question builder", () => {
  it("generates stable internal keys and resolves collisions without user input", () => {
    expect(generatedFieldKey("¿Por qué quieres venir?")).toBe("por_que_quieres_venir");
    expect(generatedFieldKey("Motivación", ["motivacion", "motivacion_2"])).toBe("motivacion_3");
  });

  it("normalizes boundary separators and falls back for labels without ASCII words", () => {
    expect(generatedFieldKey("___ Á--B ___")).toBe("a_b");
    expect(generatedFieldKey("?!___", ["question"])).toBe("question_2");
    expect(generatedFieldKey("_".repeat(100_000))).toBe("question");
  });

  it("uses the selected Spanish, Galician, or English applicant label in preview", () => {
    const label = { es: "Motivación", gl: "Motivación en galego", en: "Motivation" };
    expect(["es", "gl", "en"].map((locale) => pickText(label, locale as Language))).toEqual([
      "Motivación",
      "Motivación en galego",
      "Motivation",
    ]);
  });
});
