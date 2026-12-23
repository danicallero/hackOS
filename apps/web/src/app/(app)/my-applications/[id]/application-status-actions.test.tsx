import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { MyResponseDetail } from "@/lib/my-applications";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ language: "en", t: (key: string) => key }),
}));
vi.mock("@/components/common/empty-art", () => ({
  EmptyArt: ({ kind }: { kind: string }) => <i data-art={kind} />,
}));

import { ApplicationStatusActions } from "./application-status-actions";

const noop = () => {};

function render(status: string, response: Partial<MyResponseDetail> = {}) {
  return renderToStaticMarkup(
    <ApplicationStatusActions
      response={response as MyResponseDetail}
      status={status}
      canConfirm={status === "accepted"}
      drafting={status === "draft"}
      closesAt={null}
      acting={false}
      actionError={null}
      onConfirm={noop}
      onOpenRelease={noop}
      onOpenWithdraw={noop}
      onRetry={async () => {}}
    />,
  );
}

describe("what became of an application (H14, H15)", () => {
  it.each([
    ["draft", "inbox", "notSubmittedYet"],
    ["accepted", "gift", "youreInConfirmTitle"],
    ["confirmed", "party", "placeConfirmedSeeYou"],
    ["waitlist", "queue", "onWaitlistTitle"],
    ["rejected", "sad", "applicationRejectedTitle"],
    ["declined", "goodbye", "declinedThisPlaceTitle"],
    ["expired", "clock", "confirmationExpiredTitle"],
  ])("%s has its own drawing and title", (status, art, title) => {
    const html = render(status);
    expect(html).toContain(`data-art="${art}"`);
    expect(html).toContain(title);
  });

  it("links a confirmed place to its ticket", () => {
    expect(render("confirmed")).toContain('href="/settings/profile?tab=wallet"');
  });

  it("gives the reason of a returned draft", () => {
    const html = render("draft", { rejection_reason: "Add your university" });
    expect(html).toContain("returnedForChanges");
    expect(html).toContain("Add your university");
    expect(html).not.toContain("notSubmittedYet");
  });

  it("says nothing while the application is under review", () => {
    expect(render("review")).toBe("");
  });

  it("gives the reason of a rejection when there is one", () => {
    expect(render("rejected", { rejection_reason: "Too many applicants" })).toContain(
      "Too many applicants",
    );
  });
});
