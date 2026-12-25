import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InlineConfirm } from "@/components/common/inline-confirm";
import type { ResponseRow } from "@/lib/applications";
import { DecisionMenu } from "./decision-menu";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key }),
}));
vi.mock("@/lib/api", () => ({ api: { post: vi.fn() } }));

function Harness({
  status,
  canOverride = true,
}: {
  status: ResponseRow["status"];
  canOverride?: boolean;
}) {
  const [confirming, setConfirming] = useState<"revoke" | "reaccept" | "decline" | null>(null);
  return (
    <>
      <DecisionMenu
        status={status}
        returnOnSend={false}
        busy={false}
        run={async () => undefined}
        responseId={5}
        canOverride={canOverride}
        onRequestRevoke={() => setConfirming("revoke")}
        onRequestReaccept={() => setConfirming("reaccept")}
        onRequestDecline={() => setConfirming("decline")}
        onAccepted={() => undefined}
      />
      {confirming && (
        <InlineConfirm
          title={confirming}
          description="consequence"
          cancelLabel="cancel"
          confirmLabel={confirming}
          onCancel={() => setConfirming(null)}
          onConfirm={() => undefined}
        />
      )}
    </>
  );
}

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

async function choose(status: ResponseRow["status"], item: string) {
  act(() => root.render(<Harness status={status} />));
  const user = userEvent.setup();
  const trigger = document.querySelector(
    '[data-slot="dropdown-menu-trigger"]',
  ) as HTMLButtonElement;
  await act(async () => user.click(trigger));
  const menuItem = [...document.querySelectorAll('[role="menuitem"]')].find(
    (element) => element.textContent === item,
  ) as HTMLElement;
  await act(async () => user.click(menuItem));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return trigger;
}

describe("DecisionMenu confirmations", () => {
  it.each([
    ["accepted", "revokeSpot", "revoke"],
    ["rejected", "reaccept", "reaccept"],
    ["accepted", "declineOverride", "decline"],
  ] as const)("keeps focus on the in-place confirmation for %s → %s", async (status, item, request) => {
    const trigger = await choose(status, item);

    expect(document.querySelector("section[aria-label]")?.getAttribute("aria-label")).toBe(request);
    expect(document.activeElement).not.toBe(trigger);
    expect(document.activeElement?.textContent).toBe("cancel");
  });

  it("does not offer declining for somebody without the override permission (H15)", async () => {
    act(() => root.render(<Harness status="accepted" canOverride={false} />));
    const trigger = document.querySelector('[data-slot="dropdown-menu-trigger"]') as HTMLElement;
    await act(async () => userEvent.click(trigger));
    const items = [...document.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent);
    expect(items).toContain("revokeSpot");
    expect(items).not.toContain("declineOverride");
  });
});
