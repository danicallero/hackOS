import { ForkKnifeIcon } from "@phosphor-icons/react/dist/csr/ForkKnife";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { JourneyStage } from "@/components/journey/journey-stage";
import { RsvpStep } from "./rsvp-step";

const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "es" }) }));
vi.mock("@/lib/session", () => ({ useSessionContext: () => ({ me: { id: 7 } }) }));
vi.mock("@/components/onboarding/catering-rsvp", () => ({ CateringRsvpSection: () => null }));

it("asks in the title what each row answers (H59)", () => {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  act(() =>
    root.render(
      <JourneyStage
        screen="rsvp"
        order={0}
        wash="ceremony"
        symbol={ForkKnifeIcon}
        title="onboardingStepRsvp"
      >
        <RsvpStep allowed={[]} status="pending" pending={false} decide={vi.fn()} />
      </JourneyStage>,
    ),
  );
  expect(container.querySelector("h1")?.textContent).toBe("rsvpQuestion");
  expect(container.textContent).toContain("onboardingLeadRsvp");
  act(() => root.unmount());
  container.remove();
});
