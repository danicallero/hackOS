import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DESIGN_SYSTEM_ENTRIES } from "@/lib/design-system-registry";

vi.mock("@/components/common/stats-chart", () => ({ StatsChart: () => null }));

vi.mock("@/lib/i18n", async (importOriginal) => {
  const locale = { t: (key: string) => key, language: "en" };
  return { ...(await importOriginal<typeof import("@/lib/i18n")>()), useLocale: () => locale };
});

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

const { COMPONENT_DOCS, viewOf } = await import("./doc-views");
const { controlOf } = await import("./doc-kit");

// H72
describe("design-system reference", () => {
  const documented = DESIGN_SYSTEM_ENTRIES.filter((entry) => entry.group !== "patterns");

  it("has unique entry ids", () => {
    const ids = DESIGN_SYSTEM_ENTRIES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("relates components only to entries that exist", () => {
    const ids = new Set(DESIGN_SYSTEM_ENTRIES.map((entry) => entry.id));
    const broken = Object.entries(COMPONENT_DOCS).flatMap(([id, doc]) =>
      (doc.related ?? []).filter((other) => !ids.has(other)).map((other) => `${id}: ${other}`),
    );
    expect(broken).toEqual([]);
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
            : "text";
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
