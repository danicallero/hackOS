import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { logisticsApi, type ScheduleOwner } from "@/lib/logistics";
import { resetServerStateForTests } from "@/lib/server-state";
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

const dom = setupReactRoot();

describe("Coordinators of an activity (H59)", () => {
  it.each([
    [0, 3, { userId: 9 }],
    [1, 4, { freeTextName: "Guest" }],
  ])("puts back removed coordinator %i on Undo", async (index, id, input) => {
    resetServerStateForTests();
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

it("shows a coordinator put back after the editor was opened again (H59, #2120)", async () => {
  resetServerStateForTests();
  vi.clearAllMocks();
  let owners = [person, guest];
  vi.mocked(logisticsApi.scheduleOwners).mockImplementation(
    async () => ({ owners }) as unknown as { owners: ScheduleOwner[] },
  );
  vi.mocked(logisticsApi.removeScheduleOwner).mockImplementation(async () => {
    owners = [guest];
  });
  vi.mocked(logisticsApi.addScheduleOwner).mockImplementation(async () => {
    owners = [person, guest];
    return person as unknown as ScheduleOwner;
  });
  let coordinators!: ReturnType<typeof useCoordinators>;
  function Editor() {
    coordinators = useCoordinators(1);
    return null;
  }
  await act(async () => dom.root.render(<Editor key="first" />));
  await act(async () => coordinators.remove(0));
  await act(async () => dom.root.render(<Editor key="second" />));
  expect(coordinators.owners.map(({ name }) => name)).toEqual(["Guest"]);
  await act(async () => vi.mocked(toast.success).mock.calls[0][1]?.undo?.());
  expect(coordinators.owners.map(({ name }) => name)).toEqual(["Ada Sample", "Guest"]);
});
