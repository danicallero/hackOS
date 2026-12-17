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
});

describe("JourneyDock", () => {
  it("docks after the content, with Later last among the links and the primary at the end", () => {
    const onLater = vi.fn();
    show(
      food,
      <>
        <input />
        <JourneyDock
          primary={{ label: "Continue", onClick: vi.fn() }}
          onBack={vi.fn()}
          onLater={onLater}
          alternatives={[{ label: "Skip", onClick: vi.fn() }]}
        />
      </>,
    );
    const dock = container.querySelector(".journey-dock");
    const buttons = [...(dock?.querySelectorAll("button") ?? [])];
    expect(
      buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent),
    ).toEqual(["Skip", "onboardingLater", "onboardingBack", "Continue"]);
    expect(container.querySelector("input")?.compareDocumentPosition(dock as Element)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    act(() => buttons[1].click());
    expect(onLater).toHaveBeenCalledOnce();
  });

  it("submits the step's form from outside it and locks every action while pending", () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const step = (pending: boolean) => (
      <>
        <form id="food" onSubmit={onSubmit} />
        <JourneyDock
          primary={{ label: "Continue", form: "food" }}
          onLater={vi.fn()}
          pending={pending}
        />
      </>
    );
    show(food, step(false));
    act(() => container.querySelector<HTMLButtonElement>("button[form=food]")?.click());
    expect(onSubmit).toHaveBeenCalledOnce();

    show(food, step(true));
    expect(
      [...container.querySelectorAll<HTMLButtonElement>(".journey-dock button")].every(
        (button) => button.disabled,
      ),
    ).toBe(true);
  });
});
