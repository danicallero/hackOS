import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DESIGN_SYSTEM_ENTRIES, familyOf } from "@/lib/design-system-registry";
import { type MessageKey, type Translate, translateMessage } from "@/lib/i18n";

vi.mock("@/components/common/stats-chart", () => ({ StatsChart: () => null }));

vi.mock("@/lib/i18n", async (importOriginal) => {
  const i18n = await importOriginal<typeof import("@/lib/i18n")>();
  const t: Translate = (key, values) => i18n.translateMessage("en", key, values);
  const locale = { t, language: "en" };
  return { ...i18n, useLocale: () => locale };
});

vi.mock("@/lib/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/session")>()),
  useSessionContext: () => ({ me: null, refresh: async () => {} }),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

// jsdom lacks these; Command and the responsive menus read them on mount.
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
})) as unknown as typeof window.matchMedia;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView ??= () => {};

const theme = document.head.appendChild(document.createElement("style"));
theme.textContent = readFileSync(resolve(process.cwd(), "src/styles/theme.css"), "utf8");

const { COMPONENT_DOCS, relatedOf, viewOf } = await import("./doc-views");
const { controlOf } = await import("./doc-kit");
const { PATTERNS } = await import("./pattern-pages");
const { ART_GROUPS } = await import("./foundation-pages");
const { EMILIA_DRAWINGS } = await import("@hackos/shared/mascot-art");
const { EMPTY_ART_KINDS } = await import("@/components/common/empty-art");

// H72
describe("design-system reference", () => {
  const documented = DESIGN_SYSTEM_ENTRIES.filter((entry) => entry.group !== "patterns");

  it("has unique entry ids", () => {
    const ids = DESIGN_SYSTEM_ENTRIES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("opens every purpose of a family with the name its table links", () => {
    for (const lang of ["en", "es", "gl"]) {
      const copy = JSON.parse(
        readFileSync(
          resolve(process.cwd(), `../../packages/shared/locales/${lang}/web.json`),
          "utf8",
        ),
      );
      const wrong = DESIGN_SYSTEM_ENTRIES.filter((entry) => familyOf(entry).length > 0)
        .map((entry) => ({ name: entry.name ?? "", purpose: COMPONENT_DOCS[entry.id].purpose }))
        .filter(({ name, purpose }) => !copy[purpose].startsWith(`${name} `));
      expect(wrong).toEqual([]);
    }
  });

  it("relates components only to entries that exist", () => {
    const ids = new Set(DESIGN_SYSTEM_ENTRIES.map((entry) => entry.id));
    const broken = Object.entries(COMPONENT_DOCS).flatMap(([id, doc]) =>
      (doc.related ?? [])
        .filter((other) => !ids.has(other.split("#")[0]))
        .map((other) => `${id}: ${other}`),
    );
    expect(broken).toEqual([]);
  });

  it("links related entries both ways", () => {
    const ids = Object.keys(COMPONENT_DOCS);
    const oneWay = ids.flatMap((id) => {
      const family = familyOf(DESIGN_SYSTEM_ENTRIES.find((entry) => entry.id === id)!);
      return relatedOf(id)
        .map((link) => link.split("#")[0])
        .filter((other) => ids.includes(other) && !family.some((member) => member.id === other))
        .filter((other) => !relatedOf(other).some((link) => link.split("#")[0] === id))
        .map((other) => `${id}: ${other}`);
    });
    expect(oneWay).toEqual([]);
  });

  it("lists as used by a pattern only entries that exist", () => {
    const ids = new Set(DESIGN_SYSTEM_ENTRIES.map((entry) => entry.id));
    const broken = Object.entries(PATTERNS).flatMap(([id, { uses }]) =>
      uses.filter((other) => !ids.has(other)).map((other) => `${id}: ${other}`),
    );
    expect(broken).toEqual([]);
  });

  it("says when each illustration goes, once", () => {
    const grouped = ART_GROUPS.flatMap(({ kinds }) => kinds);
    expect([...grouped].sort()).toEqual([...EMPTY_ART_KINDS].sort());
  });

  it("shows every drawing once, under its own name", async () => {
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(viewOf("illustrations")?.body));
    const shown = [...host.querySelectorAll("[data-art]")].map((art) =>
      art.getAttribute("data-art"),
    );
    expect(shown.sort()).toEqual(Object.keys(EMILIA_DRAWINGS).sort());
    expect(new Set(Object.values(EMILIA_DRAWINGS)).size).toBe(shown.length);
    const broken = [...host.querySelectorAll('a[href^="#art-"]')].filter(
      (link) => !host.querySelector(link.getAttribute("href") ?? ""),
    );
    expect(broken).toEqual([]);
    await act(async () => root.unmount());
  });

  it("keeps no copy that no page shows", () => {
    const src = resolve(process.cwd(), "src");
    const code = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => /(?<!\.test)\.tsx?$/.test(file))
      .map((file) => readFileSync(join(src, file), "utf8"))
      .join("\n");
    const words = new Set(code.match(/\w+/g));
    const locale = resolve(process.cwd(), "../../packages/shared/locales/en/web.json");
    const unused = Object.keys(JSON.parse(readFileSync(locale, "utf8"))).filter(
      (key) => /^(ds|designSystem)[A-Z]/.test(key) && !words.has(key),
    );
    expect(unused).toEqual([]);
  });

  it.each(
    documented.map((entry) => entry.id),
  )("renders %s with an anchor per section", async (id) => {
    const view = viewOf(id);
    expect(view).not.toBeNull();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(<TooltipProvider>{view?.body}</TooltipProvider>));
    for (const anchor of view?.anchors ?? [])
      expect(host.querySelector(`#${anchor.id}`), anchor.id).not.toBeNull();
    await act(async () => root.unmount());
    host.remove();
  });

  const playgrounds = Object.entries(COMPONENT_DOCS).filter(([, doc]) => doc.playground);

  it.each(
    playgrounds,
  )("lets a reader change every %s prop its playground offers", async (_, doc) => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const start: Record<string, string | boolean> = {};
    for (const row of doc.props)
      if (controlOf(row))
        start[row.name] = row.values
          ? (row.default?.replaceAll('"', "") ?? row.values[0])
          : row.type === "boolean"
            ? row.default === "true"
            : translateMessage("en", row.sample as MessageKey);
    const html = async (values: Record<string, string | boolean>) => {
      await act(async () =>
        root.render(<TooltipProvider>{doc.playground?.(values)}</TooltipProvider>),
      );
      return host.innerHTML.replaceAll(/_r_\w+_/g, "");
    };
    const initial = await html(start);
    const ignored: string[] = [];
    for (const row of doc.props.filter(controlOf)) {
      const options = row.values?.filter((value) => value !== start[row.name]) ?? [
        typeof start[row.name] === "boolean" ? !start[row.name] : "other",
      ];
      for (const value of options)
        if ((await html({ ...start, [row.name]: value })) === initial)
          ignored.push(`${row.name}=${value}`);
    }
    expect(ignored).toEqual([]);
    await act(async () => root.unmount());
    host.remove();
  });
});
