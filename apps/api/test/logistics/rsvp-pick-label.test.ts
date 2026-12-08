import "./env.js";
import { describe, expect, it } from "vitest";

describe("RSVP label fallback", () => {
  it("prefers the requested language, then en, es, gl, then any non-blank value", async () => {
    const { pickLabel } = await import("../../src/modules/rsvps/service.js");
    expect(pickLabel({ es: "Hola", en: "Hi" }, "es")).toBe("Hola");
    expect(pickLabel({ es: "Hola", en: "Hi" }, "gl")).toBe("Hi");
    expect(pickLabel({ es: "Hola", gl: "Ola" }, "en")).toBe("Hola");
    expect(pickLabel({ es: "  ", fr: "Salut" }, "en")).toBe("Salut");
  });

  it("returns an empty string when there is nothing usable", async () => {
    const { pickLabel } = await import("../../src/modules/rsvps/service.js");
    expect(pickLabel(null, "en")).toBe("");
    expect(pickLabel(undefined, "en")).toBe("");
    expect(pickLabel({ en: " " }, "en")).toBe("");
  });
});
