import { act, renderHook } from "@testing-library/react-native";

const mockMutation = jest.fn();
jest.mock("./api", () => ({
  apiFetch: jest.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));
jest.mock("@/lib/api-mutation", () => ({
  apiMutation: (...args: unknown[]) => mockMutation(...args),
}));

import { ApiError } from "./api";
import type { NativeProject } from "./projects";
import { useProjectDraft } from "./use-project-draft";

let nextId = 1;
const open = () => {
  const project = { id: nextId++, revision: 4, responses: { name: "Old" } } as unknown;
  return renderHook(() => useProjectDraft(project as NativeProject));
};
const debounce = () => act(async () => jest.advanceTimersByTime(600));

beforeEach(() => {
  jest.useFakeTimers();
  mockMutation.mockReset().mockResolvedValue({ revision: 5 });
});
afterEach(() => jest.useRealTimers());

describe("project draft (H20)", () => {
  it("saves once after a pause, with every answer", async () => {
    const { result } = await open();
    await act(async () => result.current.change("name", "New"));
    await act(async () => result.current.change("tags", (tags: unknown) => [tags, "a"]));
    expect(result.current.state).toBe("dirty");
    await debounce();
    expect(result.current.state).toBe("saved");
    expect(mockMutation.mock.calls.map(([, body]) => body)).toEqual([
      { responses: { name: "New", tags: [undefined, "a"] }, revision: 4 },
    ]);
  });

  it("stops writing and saving once someone else changed the project", async () => {
    mockMutation.mockRejectedValueOnce(new ApiError("changed", 409));
    const { result } = await open();
    await act(async () => result.current.change("name", "Mine"));
    await debounce();
    expect(result.current.state).toBe("conflict");

    await act(async () => result.current.change("name", "Mine again"));
    await debounce();
    expect(result.current.responses).toEqual({ name: "Mine" });
    await act(async () => {
      await expect(result.current.flush()).rejects.toThrow("changed");
    });
    expect(result.current.state).toBe("conflict");
    expect(mockMutation).toHaveBeenCalledTimes(1);
  });

  it("keeps the answers of any other failure for the next save", async () => {
    mockMutation.mockRejectedValueOnce(new ApiError("down", 503));
    const { result } = await open();
    await act(async () => result.current.change("name", "Mine"));
    await debounce();
    expect(result.current.state).toBe("error");
    await act(() => result.current.flush());
    expect(result.current.state).toBe("saved");
    expect(mockMutation).toHaveBeenLastCalledWith(
      expect.any(String),
      { responses: { name: "Mine" }, revision: 4 },
      "PUT",
    );
  });
});
