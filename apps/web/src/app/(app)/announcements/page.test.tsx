import { act } from "react";
import { expect, it, vi } from "vitest";
import { setupScreen, text } from "@/test/screen";
import AnnouncementsPage from "./page";

// H50, #2094

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const { net, open, click, type, until, has } = setupScreen();

it("starts every announcement empty, without the texts of the one before", async () => {
  net.reply("GET /api/announcements", { items: [], total: 0 });
  net.reply("GET /api/announcements/targeting-options", { roles: [] });
  net.reply("GET /api/public/food-intolerances", { intolerances: [] });
  net.reply("GET /api/translations/availability", { available: false });
  net.reply("POST /api/announcements", { id: 1 });
  await open(<AnnouncementsPage />, ["announcements:manage"]);

  const create = text("toastCreateAnnouncement");
  await click("button", create);
  await type(text("titleLabel"), "Dinner");
  await type(text("messageLabel"), "It is ready");
  await click("button", create);
  await until(() => {
    if (net.requests("POST /api/announcements").length === 0) throw new Error("Not sent");
    if (has("textbox", text("titleLabel"))) throw new Error("Still open");
  });

  const [button] = [...document.querySelectorAll("button")].filter(
    (item) => item.textContent === create,
  );
  await act(async () => button?.click());
  const title = await until(() => {
    const field = document.querySelector<HTMLTextAreaElement>("#announcement-title");
    if (!field) throw new Error("Not open");
    return field;
  });
  expect(title.value).toBe("");
});
