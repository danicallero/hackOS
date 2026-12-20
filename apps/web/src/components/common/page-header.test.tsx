import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PageHeader } from "./page-header";

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("screen tab titles", () => {
  it("retains the screen title when metadata arrives late and releases it on unmount", async () => {
    act(() => root.render(<PageHeader title="Inbox" />));
    document.title = "hackOS — Hackathon management";
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(document.title).toBe("Inbox | hackOS");
    expect(document.querySelectorAll("title")).toHaveLength(1);
    act(() => root.render(null));
    document.title = "Next destination";
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(document.title).toBe("Next destination");
  });

  it("follows loaded record names and language changes without accumulating titles", () => {
    act(() => root.render(<PageHeader title="Projects" />));
    expect(document.title).toBe("Projects | hackOS");
    act(() => root.render(<PageHeader title="Team <Rocket> & friends" />));
    expect(document.title).toBe("Team <Rocket> & friends | hackOS");
    act(() => root.render(<PageHeader title="Proxectos" />));
    expect(document.title).toBe("Proxectos | hackOS");
    expect(document.head.querySelectorAll("title")).toHaveLength(1);
  });

  it("lets a record title override its mounted section header without competing writes", async () => {
    act(() =>
      root.render(
        <>
          <PageHeader title="Roles" />
          <PageHeader title="Organizer" />
        </>,
      ),
    );
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(document.title).toBe("Organizer | hackOS");
    document.title = "Late metadata";
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(document.title).toBe("Organizer | hackOS");
    act(() => root.render(<PageHeader title="Roles" />));
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(document.title).toBe("Roles | hackOS");
  });

  it("identifies sibling destinations while retaining the shared visible heading", () => {
    act(() => root.render(<PageHeader title="Home" tabTitle="Inbox" />));
    expect(document.title).toBe("Inbox | hackOS");
    expect(container.querySelector("h1")?.textContent).toBe("Home");
  });

  it("does not let an embedded specimen replace the screen title", () => {
    act(() =>
      root.render(
        <>
          <PageHeader title="Design system" />
          <PageHeader title="Example" headingLevel={2} />
        </>,
      ),
    );
    expect(document.title).toBe("Design system | hackOS");
    expect(document.head.querySelectorAll("title")).toHaveLength(1);
  });
});

describe("title position", () => {
  const contextRow = () => container.querySelector("h1")?.closest(".space-y-1")?.firstElementChild;

  it("reserves an empty context row so the title sits where a back link would put it", () => {
    act(() => root.render(<PageHeader title="Rooms" />));
    const row = contextRow();
    expect(row?.getAttribute("aria-hidden")).toBe("true");
    expect(row?.textContent).toBe("");
    expect(row?.className).toContain("min-h-(--line-height-meta)");
  });

  it("puts the back link in that same row", () => {
    act(() => root.render(<PageHeader title="Room 1" context={<a href="/rooms">Rooms</a>} />));
    const row = contextRow();
    expect(row?.hasAttribute("aria-hidden")).toBe(false);
    expect(row?.textContent).toBe("Rooms");
    expect(row?.className).toContain("min-h-(--line-height-meta)");
  });

  it("keeps embedded specimens free of the reserved row", () => {
    act(() => root.render(<PageHeader title="Example" headingLevel={2} />));
    expect(container.querySelector("[aria-hidden='true']")).toBeNull();
  });
});

describe("actions", () => {
  it("puts the primary action last, after the secondary ones", () => {
    act(() =>
      root.render(
        <PageHeader
          title="Rooms"
          primaryAction={<button type="button">New room</button>}
          secondaryActions={<button type="button">Export</button>}
        />,
      ),
    );
    const labels = [...container.querySelectorAll("[data-slot=action-group] button")].map(
      (button) => button.textContent,
    );
    expect(labels).toEqual(["Export", "New room"]);
  });
});
