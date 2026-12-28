import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LANGS, type MessageKey, translateMessage } from "./i18n";
import { type NavItem, PERSONAL_NAV, projectsTitle, WORKSPACES } from "./nav";

const root = resolve(process.cwd(), "src");
const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "design-system" ? [] : sources(path);
    return entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx") ? [path] : [];
  });

const items: NavItem[] = [...PERSONAL_NAV, ...WORKSPACES.flatMap((group) => group.items)];
const places = new Map(
  items.flatMap((item) => [
    ...(item.subItems ?? []).map((view) => [view.href, view.title] as const),
    [item.href, item.title] as const,
  ]),
);

/** The three ways a page declares its way back with a literal address. */
const BACK =
  /(?:<BackLink|\bback(?:=\{| = )\{)\s*href(?:=|: )"([^"]+)",?\s+label(?:=\{|: )\s*t\(([^;]*?)\)\s*[,}]/g;
const backs = sources(root).flatMap((path) =>
  [...readFileSync(path, "utf8").matchAll(BACK)].map(([, href, name]) => ({
    file: path.slice(root.length + 1),
    href,
    name: name.trim().replace(/,$/, ""),
  })),
);

const namesOf = (href: string, name: string): { shown: MessageKey[]; expected: MessageKey[] } => {
  const expected = places.get(href) ?? places.get(href.split("?")[0]);
  // H55: /projects is named after what the reader may do there.
  if (href === "/projects" && name.startsWith("projectsTitle("))
    return { shown: [projectsTitle(true)], expected: [projectsTitle(true)] };
  return {
    shown: [name.replaceAll('"', "") as MessageKey],
    expected: expected ? [expected] : [],
  };
};

describe("back arrows (docs/design/navigation.md, one name per destination)", () => {
  it("finds the arrows it is meant to check", () => {
    const hrefs = backs.map((back) => back.href);
    for (const href of ["/users", "/projects", "/logistics/stats?tab=during", "/applications"])
      expect(hrefs).toContain(href);
  });

  it.each(backs)("$file calls $href by its sidebar name", ({ href, name }) => {
    const { shown, expected } = namesOf(href, name);
    if (expected.length === 0) return;
    for (const language of LANGS)
      expect(shown.map((key) => translateMessage(language, key))).toEqual(
        expected.map((key) => translateMessage(language, key)),
      );
  });
});
