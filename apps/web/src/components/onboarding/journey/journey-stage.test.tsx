import { BellIcon } from "@phosphor-icons/react/dist/csr/Bell";
import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JourneyDock } from "@/components/onboarding/journey/journey-dock";
import { JourneyStage } from "@/components/onboarding/journey/journey-stage";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const food = {
  screen: "dietary",
  order: 1,
  wash: "meal",
  symbol: ForkKnifeIcon,
  title: "Food",
} as const;
const alerts = {
  screen: "notifications",
  order: 2,
  wash: "deadline",
  symbol: BellIcon,
  title: "Notifications",
} as const;

function show(
  props: Omit<ComponentProps<typeof JourneyStage<string>>, "children">,
  children = <p />,
) {
  act(() => root.render(<JourneyStage {...props}>{children}</JourneyStage>));
}
const direction = () =>
  container.querySelector(".journey-content")?.getAttribute("data-direction") ?? null;

describe("JourneyStage", () => {
  it("leaves focus alone on arrival, then moves it to each new title and slides its way", () => {
    show(food);
    expect(document.activeElement).toBe(document.body);
    expect(direction()).toBeNull();

    show(alerts);
    expect(document.activeElement).toBe(container.querySelector("h1"));
    expect(document.activeElement?.textContent).toBe("Notifications");
    expect(container.querySelector(".journey")?.getAttribute("data-wash")).toBe("deadline");
    expect(direction()).toBe("forward");

    show(food);
    expect(direction()).toBe("back");
  });

  it("opens a step from its segment and reads its answer", () => {
    const onOpen = vi.fn();
    show({
      ...alerts,
      current: "notifications",
      onOpen,
      segments: [
        { id: "dietary", label: "Food", status: "done", done: true },
        { id: "notifications", label: "Notifications", done: false },
      ],
    });
    const [first, second] = container.querySelectorAll<HTMLButtonElement>("ol button");
    expect(first.getAttribute("aria-label")).toBe("Food, done");
    expect(second.getAttribute("aria-current")).toBe("step");
    act(() => first.click());
    expect(onOpen).toHaveBeenCalledWith("dietary");
  });

  it("fills only answered steps, wherever the person stands", () => {
    const fills = () =>
      [...container.querySelectorAll("ol button > span")].map((bar) =>
        bar.classList.contains("journey-hue-fill"),
      );
    const segments = [
      { id: "profile", label: "Profile", done: false },
      { id: "dietary", label: "Food", done: true },
      { id: "notifications", label: "Notifications", done: false },
    ];
    show({ ...alerts, current: "notifications", segments });
    expect(fills()).toEqual([false, true, false]);
    // The overview and the end stand on no step: the bar still shows what was answered.
    show({ ...food, segments });
    expect(fills()).toEqual([false, true, false]);
  });
});

describe("JourneyDock", () => {
  const dockButtons = () => [
    ...container.querySelectorAll<HTMLButtonElement>(".journey-dock button"),
  ];
  const names = () =>
    dockButtons().map((button) => button.getAttribute("aria-label") ?? button.textContent);

  it("docks Back and the one way forward after the content, with nothing in the header", () => {
    show(
      { ...food, onBack: vi.fn() },
      <>
        <input />
        <JourneyDock primary={{ label: "Continue", onClick: vi.fn() }} />
      </>,
    );
    expect(names()).toEqual(["onboardingBack", "Continue"]);
    const dock = container.querySelector(".journey-dock") as Element;
    expect(container.querySelector("input")?.compareDocumentPosition(dock)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(container.querySelector("header button")).toBeNull();
  });

  it("puts the step's ways out first, then Back and the way forward", () => {
    const onLater = vi.fn();
    show(
      { ...food, onBack: vi.fn(), exits: [{ label: "Later", onClick: onLater }] },
      <JourneyDock primary={{ label: "Continue", onClick: vi.fn(), disabled: true }} />,
    );
    expect(names()).toEqual(["Later", "onboardingBack", "Continue"]);
    act(() => dockButtons()[0].click());
    expect(onLater).toHaveBeenCalledOnce();
  });

  it("keeps Back when a step has no actions yet", () => {
    show({ ...food, onBack: vi.fn() }, <p>loading</p>);
    expect(names()).toEqual(["onboardingBack"]);
  });

  it("leads with a secondary answer, then the ways out, as on every step", () => {
    const onChange = vi.fn();
    show(
      { ...food, onBack: vi.fn(), exits: [{ label: "Later", onClick: vi.fn() }] },
      <JourneyDock
        secondary={{ label: "Change", onClick: onChange }}
        primary={{ label: "Continue", onClick: vi.fn() }}
      />,
    );
    expect(names()).toEqual(["Change", "Later", "onboardingBack", "Continue"]);
    const [change, later] = dockButtons();
    expect(change.dataset.variant).toBe("ghost");
    expect(later.dataset.variant).toBe("ghost");
    act(() => change.click());
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("shows a forward action that cannot be used yet as disabled", () => {
    const onClick = vi.fn();
    show(
      { ...food, onBack: vi.fn() },
      <JourneyDock primary={{ label: "Continue", onClick, disabled: true }} />,
    );
    const forward = dockButtons().at(-1) as HTMLButtonElement;
    expect(forward.disabled).toBe(true);
    act(() => forward.click());
    expect(onClick).not.toHaveBeenCalled();
  });

  it("goes back inside a step before leaving it", () => {
    const toPart = vi.fn();
    const toStep = vi.fn();
    show({ ...food, onBack: toStep }, <JourneyDock onBack={toPart} />);
    act(() => dockButtons()[0].click());
    expect(toPart).toHaveBeenCalledOnce();
    expect(toStep).not.toHaveBeenCalled();
  });

  it("submits the step's form from outside it and locks every action while pending", () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const step = (
      <>
        <form id="food" onSubmit={onSubmit} />
        <JourneyDock primary={{ label: "Continue", form: "food" }} />
      </>
    );
    show({ ...food, onBack: vi.fn() }, step);
    act(() => container.querySelector<HTMLButtonElement>("button[form=food]")?.click());
    expect(onSubmit).toHaveBeenCalledOnce();

    show({ ...food, onBack: vi.fn(), pending: true }, step);
    expect(dockButtons()).toHaveLength(2);
    expect(dockButtons().every((button) => button.disabled)).toBe(true);
  });
});
