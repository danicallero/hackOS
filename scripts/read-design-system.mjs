#!/usr/bin/env node
// Prints /design-system as Markdown, for whoever cannot look at it. Needs the web app running.
import { chromium } from "@playwright/test";

const site = process.env.WEB_URL ?? "http://localhost:3001";
const args = process.argv.slice(2);
const searching = args[0] === "--search";
const query = searching ? args.slice(1).join(" ").trim() : "";
const requested = searching ? [] : args;

if (searching && !query) {
  console.error("Say what to look for: pnpm design-system --search notice");
  process.exit(1);
}
const status = await fetch(`${site}/design-system`, { method: "HEAD" }).then(
  (response) => response.status,
  () => null,
);
if (status !== 200) {
  console.error(
    status === null
      ? `The web app does not answer at ${site}. Start it with pnpm dev, or set WEB_URL to where it runs.`
      : `/design-system answers ${status} at ${site}. Open it in a browser to see the error.`,
  );
  process.exit(1);
}

/** Runs in the page. An example becomes one line, so its titles are not taken for sections. */
function toMarkdown(root) {
  const clean = (text) => text.replace(/\s+/g, " ").trim();
  const nameOf = (element) =>
    element.getAttribute("aria-label") ??
    (element.getAttribute("aria-labelledby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
  const isField = (element) => element.matches("input, textarea, select");
  const isHidden = (element) =>
    (element.hidden && element.getAttribute("role") !== "tabpanel") ||
    element.matches("script, style");

  function inline(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE || isHidden(node)) return "";
    if (node.matches("svg")) return " [icon] ";
    if (isField(node)) {
      if (node.type === "hidden" || node.getAttribute("aria-hidden") === "true") return "";
      const label = node.labels?.[0]?.textContent ?? (nameOf(node) || node.placeholder);
      return ` [field: ${clean(label ?? "")}${node.value ? ` = ${clean(node.value)}` : ""}] `;
    }
    const checked = node.getAttribute("aria-checked");
    if (checked)
      return ` [${node.getAttribute("role")}: ${clean(node.labels?.[0]?.textContent ?? nameOf(node))}, ${checked === "true" ? "on" : "off"}] `;
    const content = [...node.childNodes].map(inline).join("");
    if (!node.matches("button, a")) return ` ${content} `;
    const text = clean(content.replaceAll("[icon]", ""));
    const drawn = content.includes("[icon]");
    // An icon alone is read by its name, which may be an attribute or hidden text.
    const visible = clean(node.innerText ?? "");
    if (drawn && !visible) return ` [icon: ${nameOf(node) || text}] `;
    return node.matches("button") ? ` [button: ${text || nameOf(node)}] ` : ` ${text} `;
  }

  const lines = [];
  const add = (line) => line && lines.push(line);
  function block(node) {
    if (node.nodeType === Node.TEXT_NODE) return add(clean(node.textContent));
    if (node.nodeType !== Node.ELEMENT_NODE || isHidden(node)) return;
    // Navigation, and the playground: its props are in their table.
    if (node.matches("svg, nav, [aria-hidden=true], [data-slot=underline-nav], #playground"))
      return;
    if (node.matches("header > p:first-child")) return;
    const heading = /^H([1-6])$/.exec(node.tagName);
    if (heading) return add(`\n${"#".repeat(Number(heading[1]))} ${clean(inline(node))}\n`);
    if (node.matches("[data-example], [data-specimen]"))
      return add(`[example] ${clean(inline(node))} [/example]`);
    if (node.matches("[data-verdict]")) {
      const [verdict, text] = [...node.querySelectorAll(":scope > [data-verdict-part]")];
      add(`- ${clean(verdict.textContent)}: ${clean(text.textContent)}`);
      const example = node.querySelector(":scope > [data-example]");
      if (example) add(`  [example] ${clean(inline(example))} [/example]`);
      return;
    }
    if (node.matches("table")) {
      const rows = [...node.rows].map((row) =>
        [...row.cells].map((cell) => clean(inline(cell)).replaceAll("|", "\\|")),
      );
      rows.forEach((cells, index) => {
        add(`| ${cells.join(" | ")} |`);
        if (index === 0) add(`|${" --- |".repeat(cells.length)}`);
      });
      return;
    }
    if (node.matches("li")) return add(`- ${clean(inline(node))}`);
    if (node.matches("p, dt, dd, pre, button, a, label, input, textarea, span, code"))
      return add(clean(inline(node)));
    for (const child of node.childNodes) block(child);
  }
  block(root);
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    locale: "en-GB",
    viewport: { width: 1440, height: 1000 },
  });
  const open = async (search) => {
    await page.goto(`${site}/design-system${search}`, { waitUntil: "domcontentloaded" });
    await page.locator("main h1").waitFor();
    // The server draws it before the page reacts, without the colours it reads from the stylesheet.
    await page.waitForFunction(() => {
      const field = document.querySelector("#design-system-navigation input");
      return field && Object.keys(field).length > 0 && document.documentElement.lang === "en";
    });
  };
  const listed = () =>
    page.locator("#design-system-navigation a").evaluateAll((links) =>
      links.map((link) => ({
        id: new URL(link.href).searchParams.get("view"),
        name: link.textContent,
        purpose: link.dataset.purpose,
        group: link.closest("[data-group]")?.dataset.group,
      })),
    );
  const print = (entries) => {
    let group;
    for (const entry of entries) {
      if (entry.group !== group) console.log(`\n## ${entry.group}\n`);
      group = entry.group;
      console.log(`- ${entry.id} (${entry.name})${entry.purpose ? `: ${entry.purpose}` : ""}`);
    }
  };

  await open("");
  const entries = await listed();
  const unknown = requested.filter((id) => !entries.some((entry) => entry.id === id));
  if (searching) {
    const field = page.locator("#design-system-navigation input");
    await field.fill(query);
    await page
      .waitForFunction(
        (total) => document.querySelectorAll("#design-system-navigation a").length < total,
        entries.length,
        { timeout: 3000 },
      )
      .catch(() => undefined);
    const found = await listed();
    if (found.length === 0) {
      console.error(`Nothing in the design system matches “${query}”.`);
      process.exitCode = 1;
    }
    print(found);
  } else if (requested.length === 0 || unknown.length > 0) {
    if (unknown.length > 0) {
      console.error(`Not in the design system: ${unknown.join(", ")}`);
      process.exitCode = 1;
    }
    print(entries);
  } else {
    for (const id of requested) {
      await open(`?view=${id}`);
      console.log(`${await page.locator("main div:has(> header h1)").evaluate(toMarkdown)}\n`);
    }
  }
} finally {
  await browser.close();
}
