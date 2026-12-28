import { act, fireEvent, screen } from "@testing-library/react-native";

const mockHaptic = jest.fn();
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/auth-client", () => ({ getSessionCookie: jest.fn() }));
jest.mock("@/lib/api", () => ({ getCurrentSessionCookie: () => "" }));
jest.mock("@/lib/haptics", () => ({ haptic: (intent: string) => mockHaptic(intent) }));

import { CompanyCelebration } from "@/components/company-celebration";
import type { CollectionStep } from "@/lib/diary-sponsors";
import { renderMobile } from "./render";

const sponsor = { enterpriseId: 6, name: "Faro", logoUrl: null, logoNegativeUrl: null };
const later = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));

async function play(step: CollectionStep | null) {
  const onCovered = jest.fn();
  const onDone = jest.fn();
  await renderMobile(
    <CompanyCelebration
      inline
      target={{ key: 1, sponsor, step }}
      onCovered={onCovered}
      onDone={onDone}
    />,
  );
  return { onCovered, onDone };
}

describe("a scanned stand (#935)", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockHaptic.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it("moves the count once the logo has landed, with the company page open underneath", async () => {
    const { onCovered, onDone } = await play({ before: 3, collected: 4, total: 8 });
    expect(
      screen.getByLabelText("Faro. Added to your collection. 4 of 8 companies collected"),
    ).toBeTruthy();
    expect(screen.getByText("3 / 8")).toBeTruthy();
    await later(600);
    expect(onCovered).toHaveBeenCalledTimes(1);
    expect(screen.getByText("3 / 8")).toBeTruthy();
    await later(600);
    expect(screen.getByText("4 / 8")).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
    await later(2000);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(mockHaptic.mock.calls.flat()).toEqual(["medium", "light"]);
  });

  it("celebrates the last one of the album for longer", async () => {
    const { onDone } = await play({ before: 7, collected: 8, total: 8 });
    await later(3000);
    expect(onDone).not.toHaveBeenCalled();
    expect(mockHaptic).toHaveBeenLastCalledWith("success");
    await later(1000);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("leaves the count alone for a company scanned again, even with the album complete", async () => {
    const { onDone } = await play({ before: 8, collected: 8, total: 8 });
    await later(3000);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(mockHaptic.mock.calls.flat()).toEqual(["medium"]);
  });

  it("only says it was added when the album does not list it, and a tap skips it", async () => {
    const { onCovered, onDone } = await play(null);
    expect(screen.getByText("Added to your collection")).toBeTruthy();
    expect(screen.queryByText(/ \/ /)).toBeNull();
    await fireEvent.press(screen.getByTestId("company-celebration"));
    expect(onCovered).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
