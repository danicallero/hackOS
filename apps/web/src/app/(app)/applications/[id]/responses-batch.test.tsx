import type { ApplicationWorkspace } from "@hackos/shared/application-workflow";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFailure, type SentRequest } from "@/test/network";
import { responseRow } from "@/test/response-row";
import { pageText, setupScreen, text } from "@/test/screen";
import { useSharedResponseFilters } from "./response-filters";
import { ResponsesTab } from "./responses-tab";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));
vi.mock("@/lib/download", () => ({ saveBlob: vi.fn() }));

const screen = setupScreen();
const rows = [1, 2, 3].map((id) => responseRow(id));

function serve(ids: number[], waves: { wave: number; count: number }[] = []) {
  const base = "GET /api/applications/7/responses";
  screen.net.reply(`${base}/counts`, {
    active_decision_wave: 1,
    total: ids.length,
    statuses: { review: ids.length },
    waves,
    facets: {},
  });
  screen.net.reply(`${base}/ids`, { ids });
  screen.net.reply(base, { responses: rows, active_decision_wave: 1, total: ids.length });
}

function Tab({ workspace }: { workspace: ApplicationWorkspace }) {
  const shared = useSharedResponseFilters();
  return (
    <ResponsesTab
      id={7}
      template={[]}
      sections={[]}
      askShirtSize={false}
      askFoodIntolerances={false}
      reviewHiddenFields={[]}
      onStandardViewSaved={() => {}}
      workspace={workspace}
      shared={shared}
    />
  );
}

async function select(workspace: ApplicationWorkspace, ...people: number[]) {
  await screen.open(<Tab workspace={workspace} />, [
    CAPABILITIES.APPLICATIONS_DECIDE,
    CAPABILITIES.EXPORTS_RUN,
  ]);
  for (const id of people)
    await screen.click("checkbox", text("selectRowNamed", { name: `Sample ${id}` }));
}

async function accept() {
  await screen.click("button", text("decide"));
  await screen.click("menuitem", text("accept"));
}

const DECIDE = "POST /api/responses/batch/decide";

beforeEach(() => serve([3, 1, 2]));

describe("deciding on several applications at once (H14)", () => {
  it("sends the chosen ones in the order of the table, so the first get the free places", async () => {
    await select("review", 1, 3);
    await accept();
    await screen.shows(text("decisionsApplied"));
    expect(screen.net.writes()).toEqual([[DECIDE, { decision: "accepted", response_ids: [3, 1] }]]);
    expect(screen.has("button", text("decide"))).toBe(false);
  });

  it("keeps selected only the ones that were not sent", async () => {
    serve(Array.from({ length: 150 }, (_, index) => index + 1));
    screen.net.reply(DECIDE, ({ body }: SentRequest) =>
      (body as { response_ids: number[] }).response_ids[0] === 1
        ? new Response("{}", { status: 200 })
        : apiFailure(500, "internal"),
    );
    await select("review", 1);
    await screen.click("button", text("selectAllMatching", { count: 150 }));
    await screen.shows(text("selectedCount", { count: 150 }));
    await accept();
    await screen.shows(text("selectedCount", { count: 50 }));
    const sizes = screen.net
      .requests(DECIDE)
      .map(({ body }) => (body as { response_ids: number[] }).response_ids.length);
    expect(sizes).toEqual([100, 50]);
  });

  it("names who was left out", async () => {
    screen.net.reply(DECIDE, { processed: 1, skipped: [{ id: 2, code: "unknown", reason: "x" }] });
    await select("review", 1, 2);
    screen.net.reply("GET /api/applications/7/responses", ({ query }: SentRequest) =>
      Response.json({ responses: query.ids ? [rows[1]] : rows, total: 3 }),
    );
    await accept();
    await screen.shows(text("batchSkippedTitle", { count: 1 }));
    await screen.until(() => expect(pageText()).toContain(`Sample 2: ${text("batchSkipFailed")}`));
  });

  it("sends the prepared decisions of the wave on screen", async () => {
    serve([3, 1, 2], [{ wave: 1, count: 3 }]);
    await select("outbox", 2);
    await screen.click("button", text("sendDecisions"));
    await screen.shows(text("decisionsSent"));
    expect(screen.net.writes()).toEqual([
      ["POST /api/responses/batch/send-decision", { wave: 1, response_ids: [2] }],
    ]);
  });

  it("asks before taking places away", async () => {
    await select("sent", 2);
    await screen.click("button", text("moreActions"));
    await screen.click("menuitem", text("revokeSpots"));
    await screen.find("alertdialog", /./);
    expect(screen.net.writes()).toEqual([]);
    await screen.click("button", text("revokeSpots"));
    await screen.shows(text("spotsRevoked"));
    expect(screen.net.writes()).toEqual([
      ["POST /api/responses/batch/revoke-spot", { response_ids: [2] }],
    ]);
  });
});

describe("exporting applications (H13, H54)", () => {
  it.each([
    ["only the selection", [2], { response_ids: [2] }],
    ["everything without one", [], {}],
  ])("takes %s", async (_name, people, extra) => {
    screen.net.reply("GET /api/exports/applications/catalog", {
      profile: [{ key: "email", label: { en: "Email" } }],
      metadata: [],
      applications: [],
    });
    await select("review", ...people);
    await screen.click("button", text("export"));
    await screen.until(() =>
      expect(screen.net.requests("GET /api/exports/applications/catalog")).toHaveLength(1),
    );
    await screen.find("dialog", text("exportApplicationData"));
    await screen.click("button", text("export"));
    await screen.shows(text("applicationExportDownloaded"));
    const { body } = screen.net.requests("POST /api/exports/applications.zip")[0];
    const { application_ids, response_ids } = body as Record<string, unknown>;
    expect({ application_ids, ...(response_ids ? { response_ids } : {}) }).toEqual({
      application_ids: [7],
      ...extra,
    });
  });
});
