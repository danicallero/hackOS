import { expect, it, vi } from "vitest";
import { apiFailure } from "@/test/network";
import { setupScreen, text } from "@/test/screen";
import { LibraryManager } from "./library-manager";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();

it("posts edited library names and keeps them visible when saving fails", async () => {
  const path = "/api/applications/7/libraries/stack/manage";
  screen.net.reply(`GET ${path}`, { items: [{ id: 1, name: "React", usage: 1 }] });
  screen.net.reply(`GET ${path}/duplicates`, { groups: [] });
  screen.net.reply(`POST ${path}`, () => apiFailure(422, "rejected"));

  await screen.open(<LibraryManager libraryId="stack" managePath={path} />);
  const label = `${text("libraryRename")}: React`;
  await screen.type(label, "Preact");
  await screen.click("button", text("saveLibrary"));

  expect(screen.net.writes()).toEqual([[`POST ${path}`, { renames: [{ id: 1, name: "Preact" }] }]]);
  await screen.shows(text("couldNotSaveLibrary"));
  expect(await screen.find("textbox", label)).toHaveProperty("value", "Preact");
});
