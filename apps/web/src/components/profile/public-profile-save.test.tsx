import { expect, it, vi } from "vitest";
import { apiFailure } from "@/test/network";
import { setupScreen, text } from "@/test/screen";
import { PublicProfileCard } from "./public-profile-card";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();

it("sends the edited public profile and leaves the bio editable when saving fails", async () => {
  const profile = {
    directoryVisible: true,
    showSurname: false,
    showPhoto: true,
    showProject: false,
    showGithub: false,
    showDiscord: false,
    headline: null,
    bio: null,
    locationNote: null,
    socials: [],
    shareCv: false,
  };
  const route = "PUT /api/me/public-profile";
  screen.net.reply("GET /api/me/public-profile", { ...profile, cv: null });
  screen.net.reply("GET /api/me/github", { configured: false, login: null });
  screen.net.reply("GET /api/me/discord", { canLink: false, username: null });
  screen.net.reply(route, () => apiFailure(422, "rejected"));

  await screen.open(<PublicProfileCard />);
  const label = text("publicProfileBio");
  await screen.type(label, "Building web apps  ");
  await screen.click("button", text("saveChanges"));

  expect(screen.net.writes()).toEqual([[route, { ...profile, bio: "Building web apps" }]]);
  expect(screen.net.requests(route)[0]?.headers.get("Idempotency-Key")).toBeTruthy();
  await screen.shows(text("couldNotSavePublicProfile"));
  expect(await screen.find("textbox", label)).toHaveProperty("value", "Building web apps  ");
});
