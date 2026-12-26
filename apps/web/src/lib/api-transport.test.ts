import { afterEach, expect, it } from "vitest";
import { apiFailure, json, setupNetwork } from "@/test/network";
import { api, apiUpload } from "./api";
import { maintenanceStore } from "./maintenance";

const net = setupNetwork();
afterEach(() => maintenanceStore.clear());

it("sends the session with everything but public reads", async () => {
  net.reply("GET /api/public/event", {});
  net.reply("GET /api/users", {});
  await api.get("/api/users");
  await api.post("/api/public/feedback", {});
  await apiUpload("/api/me/photo", new FormData());
  await api.get("/api/public/event");
  await api.get("/api/public/event", { credentials: "include" });
  expect(net.sent.map(({ credentials }) => credentials)).toEqual([
    "include",
    "include",
    "include",
    "omit",
    "include",
  ]);
});

it.each([
  ["a read", () => api.get("/api/users"), "GET /api/users"],
  ["an upload", () => apiUpload("/api/users", new FormData()), "POST /api/users"],
])("announces the maintenance that %s runs into", async (_name, call, route) => {
  net.reply(route, () => apiFailure(503, "maintenance_in_progress", { phase: "failed" }));
  await expect(call()).rejects.toMatchObject({ status: 503 });
  expect(maintenanceStore.get()).toBe("failed");
});

it("does not take another 503 for maintenance", async () => {
  net.reply("GET /api/users", () => apiFailure(503, "unavailable"));
  await expect(api.get("/api/users")).rejects.toMatchObject({ status: 503 });
  expect(maintenanceStore.get()).toBeNull();
});

function photo(name: string) {
  const body = new FormData();
  body.set("photo", new File(["sample"], name, { lastModified: 1 }));
  return body;
}

it("repeats an upload with the same key until it is settled, and then takes a new one", async () => {
  const upload = (name = "a.png") => apiUpload("/api/me/photo", photo(name));
  net.reply("POST /api/me/photo", () => Promise.reject(new TypeError("offline")));
  await expect(upload()).rejects.toThrow();
  net.reply("POST /api/me/photo", () => apiFailure(500, "internal"));
  await expect(upload()).rejects.toThrow();
  net.reply("POST /api/me/photo", {});
  await upload();
  await upload();
  await upload("b.png");

  const keys = net.sent.map(({ headers }) => headers.get("Idempotency-Key"));
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).toBe(keys[0]);
  expect(new Set(keys.slice(2)).size).toBe(3);
});

it("asks for confirmation when a meal was already taken (H26)", async () => {
  const scan = { registered: false, message: "Already registered at 14:05" };
  net.reply("POST /api/scan", () => json(scan, 409));
  await expect(api.post("/api/scan", {})).rejects.toMatchObject({
    code: "repeat_confirmation_required",
    message: "Already registered at 14:05",
    details: scan,
  });
});

it("fails on a broken body instead of taking it for an empty one", async () => {
  net.reply("GET /api/users", () => new Response("{", { status: 200 }));
  await expect(api.get("/api/users")).rejects.toThrow(SyntaxError);
});
