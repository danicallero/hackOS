import "./env.js";
import { describe, expect, it } from "vitest";
import { buildExportBundle } from "../../src/modules/exports/bundle.js";
import { setup } from "../edition-fixtures.js";
import { createUser, useTestApp } from "../helpers.js";
import {
  addReview,
  createApplicationResponse,
  createChallenge,
  createRepoWithSubmission,
  enqueueRepo,
  joinJudgingSession,
  setAttemptReview,
} from "./fixtures.js";

/** H54 */

useTestApp();

describe("buildExportBundle (H54)", () => {
  it("does not create a personal export bundle for a synthetic fixture", async () => {
    const subject = await createUser({ email: "synthetic@example.test" });
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(`UPDATE users SET is_test_account = true WHERE id = $1`, [subject]);

    await expect(buildExportBundle(subject)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("excludes another user's applications/projects entirely", async () => {
    const a = await createUser({ email: "a@example.test", name: "Alice" });
    const b = await createUser({ email: "b@example.test", name: "Bob" });

    await createApplicationResponse(a, { appName: "Alice App" });
    const { responseId: bResponseId } = await createApplicationResponse(b, { appName: "Bob App" });
    await addReview(bResponseId, a, 4, "Bob's secret review notes");

    const bundleA = await buildExportBundle(a);
    const serialized = JSON.stringify(bundleA);
    expect(serialized).not.toContain("Bob");
    expect(serialized).not.toContain("b@example.test");
    expect(serialized).not.toContain("Bob's secret review notes");
    expect(serialized).toContain("Alice App");
  });

  it("excludes projects/judging content reached only via the subject acting as staff", async () => {
    const judgeA = await createUser({ email: "judgeA@example.test", name: "JudgeA" });
    const teamMemberB = await createUser({ email: "teamB@example.test", name: "TeamB" });

    const challengeId = await createChallenge(judgeA, "Secret Challenge");
    const repoId = await createRepoWithSubmission(teamMemberB, "Bob's Secret Repo");
    const entryId = await enqueueRepo(challengeId, repoId);
    await setAttemptReview(entryId, judgeA, { innovation: 9 });
    await joinJudgingSession(judgeA, entryId);

    const bundleA = await buildExportBundle(judgeA);
    const serialized = JSON.stringify(bundleA);
    expect(serialized).not.toContain("Bob's Secret Repo");
    expect(serialized).not.toContain("TeamB");

    const bundle = bundleA as {
      judgingParticipation: unknown[];
      projects: { submissions: unknown[] };
    };
    expect(bundle.judgingParticipation).toEqual([]);
    expect(bundle.projects.submissions).toEqual([]);
  });

  it("exports the helper profile of every edition with its own topics and hours (H61, H54)", async () => {
    const { pool } = await import("../../src/db/pool.js");
    await setup();
    const helper = await createUser();
    for (const [edition, topic, hour] of [
      ["e2", "Second topic", "10"],
      ["e2026", "Current topic", "16"],
    ]) {
      const { rows } = await pool.query(
        `INSERT INTO help_topics (name, name_key) VALUES ($1, $1) RETURNING id`,
        [topic],
      );
      await pool.query(`INSERT INTO helper_profiles (user_id, event_key) VALUES ($1, $2)`, [
        helper,
        edition,
      ]);
      await pool.query(
        `INSERT INTO helper_topics (user_id, event_key, topic_id) VALUES ($1, $2, $3)`,
        [helper, edition, rows[0].id],
      );
      await pool.query(
        `INSERT INTO helper_availability (user_id, event_key, starts_at, ends_at)
         VALUES ($1, $2, $3, $4)`,
        [helper, edition, `2026-02-01T${hour}:00:00Z`, `2026-02-01T${hour}:30:00Z`],
      );
    }

    const bundle = (await buildExportBundle(helper)) as {
      helperProfiles: { edition: string; topics: string[]; availability: { startsAt: string }[] }[];
    };
    expect(
      bundle.helperProfiles.map(({ edition, topics, availability }) => ({
        edition,
        topics,
        hours: availability.map((slot) => new Date(slot.startsAt).getUTCHours()),
      })),
    ).toEqual([
      { edition: "e2", topics: ["Second topic"], hours: [10] },
      { edition: "e2026", topics: ["Current topic"], hours: [16] },
    ]);
  });

  it("omits push token values, keeping only metadata", async () => {
    const a = await createUser();
    const { registerPushToken } = await import("./fixtures.js");
    await registerPushToken(a, "SECRET_EXPO_TOKEN");

    const bundle = await buildExportBundle(a);
    expect(JSON.stringify(bundle)).not.toContain("SECRET_EXPO_TOKEN");
  });

  it("includes dietary provenance for present values", async () => {
    const a = await createUser();
    const { pool } = await import("../../src/db/pool.js");
    await pool.query(
      `UPDATE users
          SET dietary_data_state = 'present',
              food_intolerances = '{42}', food_intolerance_notes = 'nut allergy'
        WHERE id = $1`,
      [a],
    );

    const bundle = (await buildExportBundle(a)) as {
      subject: {
        dietaryDataState: string;
        foodIntolerances: number[];
        foodIntoleranceNotes: string | null;
      };
    };
    expect(bundle.subject.dietaryDataState).toBe("present");
    expect(bundle.subject.foodIntolerances).toEqual([42]);
    expect(bundle.subject.foodIntoleranceNotes).toBe("nut allergy");
  });

  it("declining a spot does not touch its dietary data (so a re-accept keeps it)", async () => {
    const subject = await createUser({ email: "legacy@example.test" });
    const { responseId } = await createApplicationResponse(subject, {
      status: "accepted",
      responses: { motivation: "kept answer" },
    });
    const { declineByResponseId } = await import("../../src/modules/applications/service.js");

    await declineByResponseId(responseId, "web", subject, subject);
    const bundle = await buildExportBundle(subject);
    const serialized = JSON.stringify(bundle);

    expect(serialized).toContain("kept answer");
    const applications = bundle.applications as Array<{ responses: Record<string, unknown> }>;
    expect(applications).toHaveLength(1);
    expect(applications[0]?.responses).toEqual({ motivation: "kept answer" });
  });
});
