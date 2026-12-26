import { ALL_CAPABILITIES } from "@hackos/shared/capabilities";
import en from "@hackos/shared/locales/en/web.json";
import es from "@hackos/shared/locales/es/web.json";
import gl from "@hackos/shared/locales/gl/web.json";
import { describe, expect, it } from "vitest";
import {
  capabilityGroups,
  capabilityTitle,
  filterCapabilityGroups,
  roleSummary,
} from "./capability-presentation";
import type { MessageKey, Translate } from "./i18n";

const translator =
  (messages: Record<string, string>): Translate =>
  (key: MessageKey) =>
    messages[key] ?? "";

describe("capability presentation", () => {
  it.each([
    ["es", es],
    ["gl", gl],
    ["en", en],
  ])("gives every capability a short readable %s title under one menu section", (_, messages) => {
    const t = translator(messages);
    for (const capability of ALL_CAPABILITIES) {
      const title = capabilityTitle(capability, t);
      expect(title, capability).not.toBe("");
      expect(title.length, title).toBeLessThanOrEqual(72);
    }
    const grouped = capabilityGroups();
    expect(grouped.every((group) => t(group.label))).toBe(true);
    expect(grouped.flatMap((group) => group.capabilities).sort()).toEqual(
      [...ALL_CAPABILITIES].sort(),
    );
  });

  describe("what a role can do", () => {
    const t: Translate = (key, values) =>
      Object.entries(values ?? {}).reduce(
        (text, [name, value]) => text.replace(`{${name}}`, String(value)),
        (en as Record<string, string>)[key] ?? "",
      );
    const all = ALL_CAPABILITIES.filter((capability) => capability !== "*");
    const allow = (capabilities: readonly string[]) =>
      capabilities.map((capability) => ({ capability, state: "allow" as const }));

    it.each([
      [["*"], "Everything"],
      [all, "Everything"],
      [all.filter((c) => c !== "audit:read"), "Everything except: read the audit log"],
      [["queue:operate", "judge:panel"], "Judge projects, run the queue"],
      [[], "No permissions"],
      [["retired:capability"], "No permissions"],
    ])("says %j as %s", (capabilities, expected) => {
      expect(roleSummary(allow(capabilities), t)).toBe(expected);
    });

    it("tells what a role blocks apart from what it leaves unset", () => {
      const summary = roleSummary(
        [
          { capability: "users:read", state: "allow" },
          { capability: "users:write", state: "deny" },
          { capability: "tv:control", state: "inherit" },
        ],
        t,
      );
      expect(summary).toBe("See profiles. Blocks: edit profiles");
    });
  });

  it("finds capabilities by title or menu section, ignoring case and accents", () => {
    const t = translator(es);
    const found = (query: string) =>
      filterCapabilityGroups(query, t).flatMap((group) => group.capabilities);
    expect(found("AUDITORIA")).toContain("users:read");
    expect(found("pantallas de tv")).toEqual(["tv:control"]);
    expect(found("users:read")).toEqual([]);
  });
});
