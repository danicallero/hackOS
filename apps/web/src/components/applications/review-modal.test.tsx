import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { act, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { applicationStatusLabel } from "@/lib/application-workflow";
import type { ResponseRow } from "@/lib/applications";
import type { MessageKey } from "@/lib/i18n";
import { apiFailure } from "@/test/network";
import { responseRow } from "@/test/response-row";
import { pageText, setupScreen, text } from "@/test/screen";
import { ReviewModal } from "./review-modal";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const STAFF = [CAPABILITIES.APPLICATIONS_DECIDE, CAPABILITIES.APPLICATIONS_CONFIRM_OVERRIDE];
const template = [{ key: "why", label: { en: "Why" }, kind: "text", required: false }];

function Review({ responses }: { responses: ResponseRow[] }) {
  const [index, setIndex] = useState(0);
  return (
    <ReviewModal
      open
      response={responses[index]}
      applicationId={7}
      template={template as never}
      onClose={() => {}}
      onChanged={() => {}}
      onNavigate={(direction) => setIndex(index + (direction === "next" ? 1 : -1))}
      canGoPrev={index > 0}
      canGoNext={index < responses.length - 1}
    />
  );
}

const review = (patch: Partial<ResponseRow>, capabilities: Capability[] = STAFF) =>
  screen.open(<Review responses={[responseRow(5, patch)]} />, capabilities);

async function decide(item: MessageKey) {
  await screen.click("button", text("decide"));
  await screen.click("menuitem", text(item));
}

type Decision = [
  status: string,
  item: MessageKey,
  request: [route: string, body?: unknown],
  /** The status shown afterwards; `+` marks a rejection that lets them apply again. */
  shown: string,
];

const label = (status: string) =>
  applicationStatusLabel(status.replace("+", ""), text, status.endsWith("+"));

const back = (status: string): Decision => [
  status,
  "backToReview",
  ["revert-decision", { decision: "review" }],
  "review",
];

describe("deciding on an application (H14, H15)", () => {
  it.each<Decision>([
    ["review", "accept", ["decide", { decision: "accepted" }], "accepted_internal"],
    ["review", "reject", ["decide", { decision: "rejected" }], "rejected_internal"],
    [
      "review",
      "rejectAllowResubmit",
      ["decide", { decision: "rejected", return_to_draft: true }],
      "rejected_internal+",
    ],
    ["review", "moveToWaitlist", ["waitlist", {}], "waitlist_internal"],
    back("waitlist"),
    back("accepted_internal"),
    back("rejected"),
    ["accepted_internal", "sendDecision", ["send-decision"], "accepted"],
    ["rejected_internal", "sendDecision", ["send-decision"], "rejected"],
    ["waitlist_internal", "sendDecision", ["send-decision"], "waitlist"],
    [
      "rejected_internal",
      "allowResubmit",
      ["revert-decision", { decision: "rejected", return_to_draft: true }],
      "rejected_internal+",
    ],
    ["expired", "resendDecision", ["resend-decision"], "accepted"],
    ["accepted", "confirmOverride", ["confirm"], "confirmed"],
    [
      "review",
      "returnToDraft",
      ["return-to-draft", { allow_resubmit_after_close: false, auto_accept_on_resubmit: false }],
      "draft",
    ],
  ])("from %s, %s sends exactly that decision", async (status, item, [route, body], shown) => {
    await review({ status });
    await decide(item);
    await screen.shows(label(shown));
    expect(screen.net.writes()).toEqual([[`POST /api/responses/5/${route}`, body]]);
  });

  it("lets a returned answer in after closing and accepts it by itself only when chosen", async () => {
    await review({ status: "review" });
    await screen.click("button", text("decide"));
    const submenu = await screen.find("menuitem", text("returnToDraft"));
    await act(async () => {
      submenu.focus();
      await screen.user.keyboard("{ArrowRight}");
    });
    await screen.click("menuitem", text("returnToDraftAutoAccept"));
    expect(screen.net.writes()).toEqual([
      [
        "POST /api/responses/5/return-to-draft",
        { allow_resubmit_after_close: true, auto_accept_on_resubmit: true },
      ],
    ]);
  });

  it.each<[string, MessageKey, MessageKey, string, MessageKey]>([
    ["accepted", "revokeSpot", "revokeSpot", "revoke-spot", "spotRevoked"],
    ["accepted", "declineOverride", "declinePlace", "decline", "declined"],
    ["declined", "reaccept", "reaccept", "re-accept", "acceptanceSent"],
  ])("from %s, %s waits for a confirmation", async (status, item, confirm, route, shown) => {
    await review({ status });
    await decide(item);
    const button = await screen.find("button", text(confirm));
    expect(screen.net.writes()).toEqual([]);
    await act(async () => screen.user.click(button));
    await screen.shows(text(shown));
    expect(screen.net.writes()).toEqual([[`POST /api/responses/5/${route}`, undefined]]);
  });

  it("keeps the status and says so when the API refuses", async () => {
    await review({ status: "review" });
    screen.net.reply("POST /api/responses/5/decide", () => apiFailure(500, "internal"));
    await decide("accept");
    await screen.find("button", /Close|Dismiss/);
    await screen.shows(label("review"));
    expect(pageText()).not.toContain(label("accepted_internal"));
  });

  it("offers no decision to somebody who only reviews", async () => {
    await review({ status: "review" }, [CAPABILITIES.APPLICATIONS_REVIEW]);
    await screen.shows("Sample 5");
    expect(screen.has("button", text("decide"))).toBe(false);
  });

  it("undoes an acceptance from its notice", async () => {
    await review({ status: "waitlist" });
    await decide("accept");
    await screen.click("button", text("undo"));
    await screen.shows(text("acceptanceUndone"));
    expect(screen.net.writes().at(-1)).toEqual([
      "POST /api/responses/5/revert-decision",
      { decision: "review" },
    ]);
  });
});

describe("moving on while a save is on its way (H13, H14)", () => {
  /** Holds the answer to a request until the test lets it go. */
  function hold(route: string) {
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    screen.net.reply(route, () => held.then(() => new Response("{}", { status: 200 })));
    return release;
  }
  const next = async () => {
    await screen.click("button", text("nextCandidate"));
    await screen.shows("Sample 6");
  };

  it("never shows a decision, or its Undo, on the next applicant", async () => {
    await screen.open(
      <Review responses={[responseRow(5), responseRow(6, { status: "waitlist" })]} />,
      STAFF,
    );
    const release = hold("POST /api/responses/5/decide");
    await decide("accept");
    await next();
    release();
    await screen.find("button", text("undo"));
    expect(pageText()).toContain(label("waitlist"));
    expect(pageText()).not.toContain(label("accepted_internal"));

    await screen.click("button", text("undo"));
    await screen.shows(text("acceptanceUndone"));
    expect(pageText()).toContain(label("waitlist"));
    expect(screen.net.writes().at(-1)?.[0]).toBe("POST /api/responses/5/revert-decision");
  });

  it("refreshes what is behind the dialog when Undo is pressed after closing it (#2120)", async () => {
    const changed = vi.fn();
    const close = () => screen.open(<p>Record</p>, STAFF);
    await screen.open(
      <ReviewModal
        open
        response={responseRow(5)}
        applicationId={7}
        template={template as never}
        onClose={() => {}}
        onChanged={changed}
      />,
      STAFF,
    );
    await decide("accept");
    await screen.find("button", text("undo"));
    await close();
    changed.mockClear();
    await screen.click("button", text("undo"));
    await screen.shows(text("acceptanceUndone"));
    expect(changed).toHaveBeenCalledOnce();
  });

  it("never shows a rejection reason on the next applicant", async () => {
    const rejected = { status: "rejected_internal", rejection_reason: "" };
    await screen.open(
      <Review responses={[responseRow(5, rejected), responseRow(6, rejected)]} />,
      STAFF,
    );
    const release = hold("PATCH /api/responses/5/rejection-reason");
    await screen.type(text("rejectionReason"), "Meant for the fifth");
    await screen.click("button", text("saveReason"));
    await next();
    release();
    await screen.shows(text("rejectionReasonSaved"));
    expect(document.querySelector<HTMLTextAreaElement>("#rejection-reason")?.value).toBe("");
    expect(screen.net.writes()).toEqual([
      ["PATCH /api/responses/5/rejection-reason", { reason: "Meant for the fifth" }],
    ]);
  });
});

describe("notes and answers of an application (H13, H14)", () => {
  it("saves the team's notes", async () => {
    await review({}, [CAPABILITIES.APPLICATIONS_REVIEW]);
    await screen.type(text("internalNotesLabel"), "Bring a laptop");
    await screen.click("button", text("saveNotes"));
    await screen.shows(text("staffNotesSaved"));
    expect(screen.net.writes()).toEqual([
      ["PATCH /api/responses/5/staff-notes", { staff_notes: "Bring a laptop" }],
    ]);
  });

  it("sends the hidden answer keys and reports a rejected standard review view", async () => {
    screen.net.reply("PATCH /api/applications/7", () => apiFailure(403, "forbidden"));
    await review({ responses: { why: "Private answer" } }, [CAPABILITIES.APPLICATIONS_MANAGE]);

    await screen.click("button", text("moreActions"));
    const submenu = await screen.find("menuitem", text("customizeReviewView"));
    await act(async () => {
      submenu.focus();
      await screen.user.keyboard("{ArrowRight}");
    });
    await screen.click("menuitemcheckbox", "Why");
    await act(async () => {
      submenu.focus();
      await screen.user.keyboard("{ArrowRight}");
    });
    const save = await screen.find("menuitem", text("saveStandardReviewView"));
    await act(async () => {
      save.focus();
      await screen.user.keyboard("{Enter}");
    });

    await screen.shows(text("apiErrorForbidden"));
    expect(screen.net.writes()).toEqual([
      ["PATCH /api/applications/7", { review_hidden_fields: ["why"] }],
    ]);
    expect(pageText()).not.toContain(text("standardReviewViewSaved"));
  });

  it("saves every answer of the form, not only the edited one", async () => {
    await review({ responses: { why: "Before", other: "Kept" } }, [
      CAPABILITIES.APPLICATIONS_EDIT_RESPONSE,
    ]);
    await screen.click("button", text("moreActions"));
    await screen.click("menuitem", text("editAnswers"));
    await screen.type("Why", "After");
    await screen.click("button", text("saveAnswers"));
    await screen.shows(text("answersUpdated"));
    expect(screen.net.writes()).toEqual([
      ["PUT /api/responses/5", { responses: { why: "After", other: "Kept" } }],
    ]);
  });
});
