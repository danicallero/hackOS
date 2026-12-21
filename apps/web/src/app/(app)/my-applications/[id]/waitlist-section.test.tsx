import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values?: Record<string, string>) =>
      values?.sender ? `${key}:${values.sender}` : key,
  }),
}));

import { SubmissionNotice } from "./waitlist-section";

let container: HTMLDivElement;
let root: Root;
const scrollIntoView = vi.fn();

beforeEach(() => {
  scrollIntoView.mockReset();
  Element.prototype.scrollIntoView = scrollIntoView;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("SubmissionNotice", () => {
  it("tells a submitted applicant the sender inline, without a dialog", () => {
    act(() => root.render(<SubmissionNotice waitlist={false} sender="team@example.test" />));

    const notice = container.querySelector('[role="status"]');
    // The stepper and status already say it was submitted.
    expect(notice?.querySelector('[data-slot="alert-title"]')).toBeNull();
    expect(notice?.querySelectorAll("p")).toHaveLength(1);
    expect(notice?.textContent).toContain("applicationSubmissionNoticeDecision:team@example.test");
    expect(notice?.textContent).toContain("applicationSubmissionNoticeSpam");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("leaves the waitlist state to its own section and adds only the sender", () => {
    act(() => root.render(<SubmissionNotice waitlist sender="team@example.test" />));

    const notice = container.querySelector('[role="status"]');
    expect(notice?.querySelector('[data-slot="alert-title"]')).toBeNull();
    expect(notice?.textContent).toContain("waitlistSenderNotice:team@example.test");
    expect(notice?.textContent).toContain("waitlistJoinedSpam");
  });
});
