import { describe, expect, it } from "vitest";
import {
  campaignTextParts,
  handleInLink,
  linkedinAccountUrl,
  mentionsWrittenIn,
} from "./campaign-mentions.js";

const ACME = { kind: "company", id: "urn:li:organization:1", name: "Acme" } as const;
const SPAIN = { kind: "company", id: "urn:li:organization:2", name: "Acme (Spain)" } as const;
const ANA = { kind: "member", id: "urn:li:person:a", name: "Ana Pérez" } as const;
const ROLE = { kind: "role", id: "701", name: "Hacker" } as const;

const named = (text: string, mentions = [ACME, SPAIN, ANA]) =>
  campaignTextParts(text, mentions).flatMap(({ mention }) => mention?.id ?? []);

describe("accounts named in a post (#1420)", () => {
  it("cuts the text at each one, the longest name first", () => {
    const text = "Thanks @Acme (Spain), @Ana Pérez and @Acme!";
    expect(named(text)).toEqual([SPAIN.id, ANA.id, ACME.id]);
    expect(
      campaignTextParts(text, [ACME, SPAIN, ANA])
        .map((part) => part.text)
        .join(""),
    ).toBe(text);
  });

  it.each([
    ["a longer word", "@Acmes"],
    ["an address", "hi@Acme"],
    ["another case", "@acme"],
    ["no @", "Acme"],
  ])("does not link %s", (_name, text) => {
    expect(named(text)).toEqual([]);
  });

  it("forgets the ones that the text no longer names, never who is notified in Discord", () => {
    expect(mentionsWrittenIn("Thanks @Acme", [ACME, ANA, ROLE])).toEqual([ACME, ROLE]);
  });
});

describe("links of profiles", () => {
  it.each([
    ["https://www.linkedin.com/company/acme/about/?x=1", "https://www.linkedin.com/company/acme"],
    ["es.linkedin.com/in/ana-perez", "https://www.linkedin.com/in/ana-perez"],
    ["https://linkedin.com/school/udc", "https://www.linkedin.com/company/udc"],
    ["https://www.linkedin.com/feed/", null],
    ["https://notlinkedin.com/in/ana", null],
    ["Acme", null],
  ])("reads %s", (link, expected) => {
    expect(linkedinAccountUrl(link)).toBe(expected);
  });

  it("takes the handle where it is enough", () => {
    expect(handleInLink("instagram", "https://www.instagram.com/acme.es/?hl=es")).toBe("acme.es");
    expect(handleInLink("x", "twitter.com/acme")).toBe("acme");
    expect(handleInLink("x", "https://x.com/acme/status/1")).toBeNull();
    expect(handleInLink("linkedin", "https://x.com/acme")).toBeNull();
  });
});
