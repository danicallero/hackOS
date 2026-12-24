jest.mock("./api", () => ({ apiFetch: jest.fn() }));

import { sameDietaryDraft, setNoRestrictions, toggleIntolerance } from "./dietary";

// #933, H7: the dietary answer edited in Account and in the onboarding.

const draft = { noRestrictions: false, intolerances: [2], notes: "nuts" };

it("keeps No restrictions exclusive", () => {
  const none = setNoRestrictions(draft, true);
  expect(none).toEqual({ noRestrictions: true, intolerances: [], notes: "" });
  expect(toggleIntolerance(none, 5, true)).toEqual({
    noRestrictions: false,
    intolerances: [5],
    notes: "",
  });
});

it("finds nothing to save in an answer taken back to what it was", () => {
  const back = toggleIntolerance(toggleIntolerance(draft, 5, true), 5, false);
  expect(sameDietaryDraft(back, draft)).toBe(true);
  expect(sameDietaryDraft({ ...draft, notes: " nuts " }, draft)).toBe(true);
  expect(sameDietaryDraft({ ...draft, intolerances: [5] }, draft)).toBe(false);
  expect(sameDietaryDraft(setNoRestrictions(draft, true), draft)).toBe(false);
});
