import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import es from "@hackos/shared/locales/es/web.json";
import { describe, expect, it } from "vitest";
import { decodeDestination, destinationOf, encodeDestination } from "./share-destination";

const routes = readdirSync(fileURLToPath(new URL("../app", import.meta.url)), {
  recursive: true,
  encoding: "utf8",
})
  .filter((file) => /(^|\/)page\.tsx$/.test(file))
  .map((file) =>
    `/${file}`
      .replace(/\/\([^)]+\)/g, "")
      .replace(/\/page\.tsx$/, "")
      .replace(/\[[^\]]+\]/g, "7"),
  );

const EVENT_SCREENS = ["", "/event", "/onboarding", "/tv"];

describe("share destinations (H11)", () => {
  it("gives every route its own context", () => {
    const generic = routes.filter((route) => destinationOf(route || "/", null).kind === "home");
    expect(generic.sort()).toEqual([...EVENT_SCREENS].sort());
  });

  it("has copy for every page it names and round-trips it", () => {
    for (const route of routes) {
      const destination = destinationOf(route || "/", null);
      if (destination.kind === "page") expect(es).toHaveProperty(destination.page);
      expect(decodeDestination(encodeDestination(destination))).toEqual(destination);
    }
  });

  it("keeps the design-system section, and drops one that does not exist", () => {
    const section = destinationOf("/design-system", null, "button");
    expect(encodeDestination(section)).toBe("design-system-button");
    expect(decodeDestination("design-system-button")).toEqual(section);
    expect(encodeDestination(destinationOf("/design-system", null, "Free text"))).toBe(
      "design-system",
    );
  });

  it.each([
    ["/users/41", "users"],
    ["/s/AB12CD", "companyTagSignInTitle"],
    ["/verify/XYZ-123", "certificateVerifyTitle"],
    ["/help-desk/requests/9/requester", "helpDeskTitle"],
  ])("keeps only the section of %s", (path, page) => {
    const destination = destinationOf(path, null);
    expect(destination).toEqual({ kind: "page", page });
    expect(encodeDestination(destination)).toBe(page);
  });

  it("previews the page behind a sign-in or sign-up link", () => {
    expect(destinationOf("/signup", "/my-applications/12?a=b")).toEqual({ kind: "form", id: 12 });
    expect(destinationOf("/login", "/my-queue")).toEqual({ kind: "page", page: "myQueue" });
  });

  it("ignores a next destination outside the app", () => {
    expect(destinationOf("/signup", "//evil.test/my-applications/12")).toEqual({
      kind: "page",
      page: "createYourAccount",
    });
  });

  it("draws nothing it did not produce", () => {
    expect(decodeDestination("Free text")).toEqual({ kind: "home" });
    expect(decodeDestination("form-1x")).toEqual({ kind: "home" });
  });
});
