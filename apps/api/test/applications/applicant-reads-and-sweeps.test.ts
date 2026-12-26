import "./env.js";
import { S3Client } from "@aws-sdk/client-s3";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pool } from "../../src/db/pool.js";
import { asUser, createUser, createUserWithCapabilities, useTestApp } from "../helpers.js";
import { createApplication, createResponse } from "./fixtures.js";

const getApp = useTestApp();

afterEach(() => {
  vi.restoreAllMocks();
});

describe("applicant response shape (H14)", () => {
  it("returns only applicant columns, never staff or delivery bookkeeping", async () => {
    const appId = await createApplication();
    const userId = await createUser({ emailVerified: true });
    const responseId = await createResponse(userId, appId, {
      status: "accepted_internal",
      responses: { motivation: "yes" },
    });
    await pool.query(
      `UPDATE application_responses
          SET confirmation_reminder_level = 2,
              confirmation_reminder_basis = now(), rejection_reason = 'private note'
        WHERE id = $1`,
      [responseId],
    );
    const a = await getApp();
    const res = await a.inject({
      method: "GET",
      url: `/api/applications/${appId}/response`,
      headers: asUser(userId),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ id: responseId, status: "review", rejection_reason: null });
    expect(body.responses).toEqual({ motivation: "yes" });
    expect(body).not.toHaveProperty("confirmation_reminder_level");
    expect(body).not.toHaveProperty("confirmation_reminder_basis");
    expect(body).not.toHaveProperty("confirmation_token_id");
  });
});

describe("confirmation reminder batches (H15)", () => {
  it("does not let rows that were already reminded crowd out the owed one", async () => {
    const { sendDueConfirmationReminders } = await import(
      "../../src/modules/applications/confirmation-reminders.js"
    );
    const appId = await createApplication({ confirmation_window_hours: 168 });
    const sentAt = new Date(Date.now() - 100 * 3600_000).toISOString();
    const userIds = await Promise.all(
      Array.from({ length: 200 }, () => createUser({ emailVerified: true })),
    );
    const ids: number[] = [];
    for (const userId of userIds) {
      ids.push(
        await createResponse(userId, appId, { status: "accepted", decision_sent_at: sentAt }),
      );
    }
    await pool.query(
      `UPDATE application_responses
          SET confirmation_reminder_level = 1, confirmation_reminder_basis = decision_sent_at
        WHERE id = ANY($1)`,
      [ids],
    );
    const owedUser = await createUser({ emailVerified: true });
    await createResponse(owedUser, appId, { status: "accepted", decision_sent_at: sentAt });

    expect((await sendDueConfirmationReminders()).sent).toBe(1);
    const { rows } = await pool.query(
      `SELECT 1 FROM notification_outbox WHERE user_id = $1 AND channel = 'email'`,
      [owedUser],
    );
    expect(rows).toHaveLength(1);
  });
});

describe("food intolerance labels (H12)", () => {
  it("falls back from a missing Galician or Spanish label instead of copying English", async () => {
    const { enrichTemplate } = await import("../../src/modules/applications/forms.js");
    await pool.query(
      `INSERT INTO food_intolerances (label, proposed_by) VALUES
      ($1::jsonb, NULL), ($2::jsonb, NULL), ($3::jsonb, NULL)`,
      [
        JSON.stringify({ en: "Gluten", es: "Gluten ES", gl: "Gluten GL" }),
        JSON.stringify({ en: "Lactose", es: "Lactosa" }),
        JSON.stringify({ en: "Nuts" }),
      ],
    );
    const fields = await enrichTemplate({ ask_shirt_size: false, ask_food_intolerances: true }, []);
    const field = fields.find((f) => f.key === "food_intolerances");
    const labels = (field?.options ?? []).map((o) => o.label);
    expect(labels).toContainEqual({ en: "Gluten", es: "Gluten ES", gl: "Gluten GL" });
    expect(labels).toContainEqual({ en: "Lactose", es: "Lactosa", gl: "Lactosa" });
    expect(labels).toContainEqual({ en: "Nuts", es: "Nuts", gl: "Nuts" });
  });
});

describe("private upload download (H12)", () => {
  const s3Error = (name: string, status: number) =>
    Object.assign(new Error(name), { name, $metadata: { httpStatusCode: status } });

  it("answers 404 for a missing object but 503 when storage itself fails", async () => {
    const userId = await createUser({ emailVerified: true });
    const url = `/api/files/download?key=${encodeURIComponent(`uploads/1/${userId}/never-written.pdf`)}`;
    const a = await getApp();
    const missing = await a.inject({ method: "GET", url, headers: asUser(userId) });
    expect(missing.statusCode).toBe(404);

    vi.spyOn(S3Client.prototype, "send").mockRejectedValue(s3Error("InternalError", 500) as never);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = await a.inject({ method: "GET", url, headers: asUser(userId) });
    expect(broken.statusCode).toBe(503);
  });

  it("refuses somebody else's file without review access and never asks storage for it", async () => {
    const owner = await createUser({ emailVerified: true });
    const stranger = await createUser({ emailVerified: true });
    const reviewer = await createUserWithCapabilities([CAPABILITIES.APPLICATIONS_REVIEW]);
    const storage = vi
      .spyOn(S3Client.prototype, "send")
      .mockRejectedValue(s3Error("NotFound", 404) as never);
    const url = `/api/files/download?key=${encodeURIComponent(`uploads/1/${owner}/cv.pdf`)}`;
    const a = await getApp();
    expect((await a.inject({ method: "GET", url, headers: asUser(stranger) })).statusCode).toBe(
      403,
    );
    expect((await a.inject({ method: "GET", url })).statusCode).toBe(401);
    expect(storage).not.toHaveBeenCalled();
    expect((await a.inject({ method: "GET", url, headers: asUser(reviewer) })).statusCode).toBe(
      404,
    );
  });
});
