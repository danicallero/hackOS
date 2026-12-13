import { describe, expect, it } from "vitest";
import type { Challenge } from "@/lib/challenges";
import { challengeGaps } from "./enterprise-summary";

const challenge = (values: Partial<Challenge> = {}) =>
  ({
    id: 1,
    title: "Challenge",
    title_i18n: null,
    description: "",
    description_i18n: null,
    criteria: null,
    criteria_i18n: null,
    prizes: null,
    judging_panel_criteria: null,
    target_seconds_per_team: null,
    max_in_waiting_area: null,
    visibility: "visible",
    available_from: null,
    created_at: "",
    updated_at: "",
    ...values,
  }) as Challenge;

describe("challengeGaps (H73)", () => {
  it("reports missing description, criteria and prizes", () => {
    expect(challengeGaps(challenge())).toEqual(["description", "criteria", "prizes"]);
  });

  it("accepts translated text and a non-empty prize list", () => {
    expect(
      challengeGaps(
        challenge({
          description: { es: "Descripción" },
          criteria: { gl: "Criterios" },
          prizes: [{ name: "Prize" }],
        }),
      ),
    ).toEqual([]);
  });
});
