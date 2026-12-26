import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PageHeader } from "./page-header";
import { RecordLayout } from "./record-layout";
import { StatusBadge } from "./status-badge";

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

describe("staying on screen", () => {
  const height = () => document.documentElement.style.getPropertyValue("--sticky-top-height");
  const inApp = (page: React.ReactNode) =>
    act(() => root.render(<div data-app-main="">{page}</div>));

  it("gives its height to what sticks under it, and takes it back when it leaves", () => {
    inApp(<PageHeader title="Projects" />);
    expect(container.querySelector("header")?.dataset.stickyTop).toBe("");
    expect(height()).toBe("0px");
    inApp(null);
    expect(height()).toBe("");
  });

  it("moves with the bar that holds it", () => {
    inApp(<RecordLayout header={<PageHeader title="Ada" />}>Record</RecordLayout>);
    const bars = container.querySelectorAll("[data-sticky-top]");
    expect(bars).toHaveLength(1);
    expect(bars[0].querySelector("h1")?.textContent).toBe("Ada");
  });

  it("keeps a tinted record's title and views in one bar, out of its backdrop", () => {
    inApp(
      <RecordLayout backdrop={{}} header={<PageHeader title="Ada" />} views={<nav>Views</nav>}>
        Record
      </RecordLayout>,
    );
    const bars = container.querySelectorAll("[data-sticky-top]");
    expect(bars).toHaveLength(1);
    expect(bars[0].textContent).toBe("AdaViews");
    expect(bars[0].closest("[data-hero-bleed]")).toBeNull();
  });

  it("does not measure itself under the public top bar", () => {
    act(() => root.render(<PageHeader title="Gallery" />));
    expect(height()).toBe("");
  });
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
  it("draws the way back at the start of the title row, not on a row of its own", () => {
    act(() => root.render(<PageHeader title="Room 1" context={<a href="/rooms">Rooms</a>} />));
    const row = container.querySelector("h1")?.parentElement;
    expect(row?.firstElementChild?.textContent).toBe("Rooms");
    expect(container.querySelector("[aria-hidden='true']")).toBeNull();
  });

  it("spends no row on a page without a way back", () => {
    act(() => root.render(<PageHeader title="Rooms" />));
    expect(container.querySelector("h1")?.parentElement?.firstElementChild?.tagName).toBe("H1");
  });
});

describe("status", () => {
  const badge = <StatusBadge tone="success">Open</StatusBadge>;

  it("follows the title on its line, outside the heading's name, and leaves the facts below", () => {
    act(() => root.render(<PageHeader title="Mentors" state={badge} meta={<i>3 May</i>} />));
    const line = container.querySelector('[data-slot="title-line"]');
    expect(line?.firstElementChild?.textContent).toBe("Mentors");
    expect(line?.querySelector('[data-slot="status-badge"]')?.textContent).toBe("Open");
    expect(line?.contains(container.querySelector("i"))).toBe(false);
  });

  it("is contained only in the header", () => {
    act(() =>
      root.render(
        <>
          <PageHeader title="Mentors" state={badge} meta={badge} />
          {badge}
        </>,
      ),
    );
    const washes = [...container.querySelectorAll('[data-slot="status-badge"]')].map((item) =>
      item.classList.contains("bg-success/10"),
    );
    expect(washes).toEqual([true, false, false]);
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
