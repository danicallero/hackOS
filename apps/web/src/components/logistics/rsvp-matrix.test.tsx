import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Member, MemberCell } from "./rsvp-matrix";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/session", () => ({ useMe: () => ({ id: 1 }) }));

let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(async () => {
  await act(async () => root.unmount());
  node.remove();
});

const member = (items: Member["items"]): Member => ({
  userId: 1,
  name: "Ana",
  surname: null,
  photoUrl: null,
  items,
});
const item = {
  activityId: 2,
  name: "Dinner",
  date: "2027-02-26",
  startsAt: "2027-02-26T20:30:00Z",
  isMeal: true,
  answer: null,
};

describe("MemberCell (H43, H55)", () => {
  it("links the viewer to their own answers only when they were asked something", async () => {
    await act(async () => root.render(<MemberCell member={member([item])} />));
    expect(node.querySelector("a")?.getAttribute("href")).toBe("/settings/profile?tab=attendance");

    await act(async () => root.render(<MemberCell member={member([])} />));
    expect(node.textContent).toContain("sponsorRsvpYou");
    expect(node.querySelector("a")).toBeNull();
  });
});
