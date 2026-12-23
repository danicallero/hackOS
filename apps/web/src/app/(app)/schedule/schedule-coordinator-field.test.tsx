import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { logisticsApi, type ScheduleOwner } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import { setupReactRoot } from "@/test/react-root";
import { useCoordinators } from "./schedule-coordinator-field";

vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/logistics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/logistics")>();
  return {
    ...actual,
    logisticsApi: {
      ...actual.logisticsApi,
      scheduleOwners: vi.fn(),
      addScheduleOwner: vi.fn(),
      removeScheduleOwner: vi.fn(),
    },
  };
});

const person = {
  id: 3,
  userId: 9,
  freeTextName: null,
  name: "Ada",
  surname: "Sample",
  email: "a@x.test",
};
const guest = {
  id: 4,
  userId: null,
  freeTextName: "Guest",
  name: null,
  surname: null,
  email: null,
};

describe("Coordinators of an activity (H59)", () => {
  const dom = setupReactRoot();

  it.each([
    [0, 3, { userId: 9 }],
    [1, 4, { freeTextName: "Guest" }],
  ])("puts back removed coordinator %i on Undo", async (index, id, input) => {
    vi.clearAllMocks();
    vi.mocked(logisticsApi.scheduleOwners).mockResolvedValue({
      owners: [person, guest] as unknown as ScheduleOwner[],
    } as Awaited<ReturnType<typeof logisticsApi.scheduleOwners>>);
    let coordinators!: ReturnType<typeof useCoordinators>;
    function Harness() {
      coordinators = useCoordinators(1);
      return null;
    }
    await act(async () => dom.root.render(<Harness />));
    await act(async () => coordinators.remove(index));
    expect(logisticsApi.removeScheduleOwner).toHaveBeenCalledWith(1, id);
    await act(async () => vi.mocked(toast.success).mock.calls[0][1]?.undo?.());
    expect(logisticsApi.addScheduleOwner).toHaveBeenCalledWith(1, input);
  });
});
