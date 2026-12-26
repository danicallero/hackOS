import { describe, expect, it, vi } from "vitest";
import { apiFailure } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";
import { LateGrantsTab } from "./late-grants-tab";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const GRANTS = "GET /api/applications/7/late-grants";
const person = { name: "Sample", surname: "Person", email: "sample@example.test" };
const granted = {
  ...person,
  user_id: 24,
  auto_accept: false,
  expires_at: null,
  expired: false,
  has_draft: false,
};

async function openForm() {
  screen.net.reply(GRANTS, { grants: [] });
  screen.net.reply(`${GRANTS}/candidates`, { users: [{ ...person, id: 24 }] });
  await screen.open(<LateGrantsTab id={7} />);
  await screen.click("button", text("lateGrantAllow"));
  await screen.find("dialog", text("lateGrantAllow"));
}

describe("letting one person apply after the deadline (H10, H12)", () => {
  it.each([false, true])("sends who and whether they are accepted at once: %s", async (atOnce) => {
    await openForm();
    await screen.click("combobox", /./);
    await screen.type(text("search"), "sample");
    await screen.click("option", /Sample Person/);
    if (atOnce) await screen.click("checkbox", text("lateGrantAutoAccept"));
    screen.net.reply(GRANTS, { grants: [{ ...granted, auto_accept: atOnce }] });
    await screen.click("button", text("lateGrantAllow"));
    await screen.shows(person.email);
    expect(screen.net.requests(`${GRANTS}/candidates`).at(-1)?.query).toEqual({ q: "sample" });
    expect(screen.net.writes()).toEqual([
      ["PUT /api/applications/7/late-grants/24", { auto_accept: atOnce, expires_at: null }],
    ]);
  });

  it("asks for the person before sending anything", async () => {
    await openForm();
    await screen.click("button", text("lateGrantAllow"));
    await screen.shows(text("fieldRequired"));
    expect(screen.net.writes()).toEqual([]);
  });

  it("takes the permission back", async () => {
    screen.net.reply(GRANTS, { grants: [granted] });
    await screen.open(<LateGrantsTab id={7} />);
    await screen.shows(person.email);
    screen.net.reply(GRANTS, { grants: [] });
    await screen.click("button", text("moreActions"));
    await screen.click("menuitem", text("lateGrantRevoke"));
    await screen.shows(text("lateGrantNone"));
    expect(screen.net.writes()).toEqual([["DELETE /api/applications/7/late-grants/24", undefined]]);
  });

  it("keeps the person listed when it could not be taken back", async () => {
    screen.net.reply(GRANTS, { grants: [granted] });
    screen.net.reply("DELETE /api/applications/7/late-grants/24", () =>
      apiFailure(500, "internal"),
    );
    await screen.open(<LateGrantsTab id={7} />);
    await screen.click("button", text("moreActions"));
    await screen.click("menuitem", text("lateGrantRevoke"));
    await screen.find("button", /Close|Dismiss/);
    expect(pageText()).toContain(person.email);
  });
});
