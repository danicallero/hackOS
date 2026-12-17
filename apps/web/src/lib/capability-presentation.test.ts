import { ALL_CAPABILITIES } from "@hackos/shared/capabilities";
import en from "@hackos/shared/locales/en/web.json";
import es from "@hackos/shared/locales/es/web.json";
import gl from "@hackos/shared/locales/gl/web.json";
import { describe, expect, it } from "vitest";
import {
  capabilityGroups,
  capabilityTitle,
  filterCapabilityGroups,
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

  it("finds capabilities by title or menu section, ignoring case and accents", () => {
    const t = translator(es);
    const found = (query: string) =>
      filterCapabilityGroups(query, t).flatMap((group) => group.capabilities);
    expect(found("AUDITORIA")).toContain("users:read");
    expect(found("pantallas de tv")).toEqual(["tv:control"]);
    expect(found("users:read")).toEqual([]);
  });
});
