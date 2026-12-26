import { describe, expect, it } from "vitest";
import { relativeTime } from "./relative-time";

const NOW = Date.parse("2026-11-09T12:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

describe("relativeTime", () => {
  it("uses the largest unit that fits", () => {
    expect(relativeTime(ago(0), NOW, "es")).toBe("ahora");
    expect(relativeTime(ago(5), NOW, "es")).toBe("hace 5 minutos");
    expect(relativeTime(ago(125), NOW, "es")).toBe("hace 2 horas");
    expect(relativeTime(ago(60 * 24), NOW, "es")).toBe("ayer");
  });
});
