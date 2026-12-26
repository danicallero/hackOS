import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { LinkButton, LinkIconButton } from "./link-button";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a data-router="" href={href} {...props}>
      {children}
    </a>
  ),
}));

async function link(node: ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  await act(async () => createRoot(host).render(node));
  const anchor = host.querySelector("a");
  if (!anchor) throw new Error("no link");
  return anchor;
}

// H55
it.each([
  ["/schedule", true],
  ["/api/exports/projects.csv", false],
  ["https://api.example.test/api/exports/projects.csv", false],
  ["#faq", false],
])("sends %s through the router: %s", async (href, routed) => {
  const anchor = await link(<LinkButton href={href}>Go</LinkButton>);
  expect(anchor.hasAttribute("data-router")).toBe(routed);
  expect(anchor.getAttribute("href")).toBe(href);
});

it("says that it opens another tab, whichever way it is named", async () => {
  const text = await link(
    <LinkButton href="/tv" newTab>
      Screen
    </LinkButton>,
  );
  expect(text.textContent).toBe("Screen opensInNewTab");
  expect(text.querySelector("svg")).not.toBeNull();
  expect(text.target).toBe("_blank");
  expect(text.rel).toBe("noopener noreferrer");
  const named = await link(
    <LinkButton href="/tv" newTab aria-label="Screen">
      <i />
    </LinkButton>,
  );
  expect(named.getAttribute("aria-label")).toBe("Screen opensInNewTab");
  expect(named.querySelector("svg")).toBeNull();
  const icon = await link(
    <LinkIconButton href="/tv" newTab label="Screen">
      <i />
    </LinkIconButton>,
  );
  expect(icon.getAttribute("aria-label")).toBe("Screen opensInNewTab");
});

it("cannot be followed while disabled", async () => {
  const anchor = await link(
    <LinkButton href="/tv" disabled>
      Screen
    </LinkButton>,
  );
  expect(anchor.getAttribute("aria-disabled")).toBe("true");
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  anchor.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
});
