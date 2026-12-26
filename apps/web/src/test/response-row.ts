import type { ResponseRow } from "@/lib/applications";

export const responseRow = (id: number, patch: Partial<ResponseRow> = {}): ResponseRow => ({
  id,
  user_id: 100 + id,
  name: `Sample ${id}`,
  email: `sample${id}@example.test`,
  shirt_size: null,
  food_intolerances: [],
  food_intolerance_notes: null,
  status: "review",
  responses: {},
  staff_notes: null,
  submitted_at: null,
  decision_sent_at: null,
  confirmation_expires_at: null,
  confirmed_at: null,
  declined_at: null,
  avg_score: null,
  review_count: 0,
  reviews: [],
  ...patch,
});
