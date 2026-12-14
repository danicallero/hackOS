// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { GET } from "./route";

vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

describe("share image (H11)", () => {
  it("renders a 1200x630 PNG from the edition palette and fonts", async () => {
    vi.spyOn(api, "get").mockResolvedValue({
      name: "A hackathon with a very long name that wraps onto several lines",
      timezone: "Europe/Madrid",
      eventStartsAt: null,
      eventEndsAt: null,
      venueName: null,
    });
    const response = await GET(new Request("http://localhost/og?lang=gl&to=home"));
    const png = Buffer.from(await response.arrayBuffer());
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(response.headers.get("cache-control")).toContain("max-age=3600");
  });
});
