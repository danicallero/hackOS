import userEvent from "@testing-library/user-event";
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { DirectoryPicker } from "./directory-picker";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
let sessionStatus: "authenticated" | "unauthenticated" = "unauthenticated";

vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      public readonly status: number,
      public readonly code: string,
      message: string,
    ) {
      super(message);
    }
  },
  api: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/session", () => ({ useSessionContext: () => ({ status: sessionStatus }) }));
vi.mock("@/lib/toast", () => ({ toast: { error: toastError, success: vi.fn() } }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, ...props }: React.ComponentProps<"button">) => (
    <button {...props}>{children}</button>
  ),
}));
vi.mock("@/components/ui/command", () => ({
  Command: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CommandEmpty: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  CommandGroup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CommandInput: ({
    onValueChange,
    value,
  }: {
    onValueChange: (value: string) => void;
    value: string;
  }) => <input value={value} onChange={(event) => onValueChange(event.target.value)} />,
  CommandItem: ({
    children,
    disabled,
    onSelect,
  }: {
    children: React.ReactNode;
    disabled?: boolean;
    onSelect: () => void;
  }) => (
    <button type="button" disabled={disabled} onClick={onSelect}>
      {children}
    </button>
  ),
  CommandList: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("radix-ui", () => ({
  Popover: {
    // The mock keeps its content mounted, so report the popover as open: the
    // picker only searches while open (#1227).
    Root: ({
      children,
      onOpenChange,
    }: {
      children: React.ReactNode;
      onOpenChange?: (open: boolean) => void;
    }) => {
      useEffect(() => onOpenChange?.(true), [onOpenChange]);
      return <>{children}</>;
    },
    Trigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    Content: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    Portal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const mockGet = api.get as ReturnType<typeof vi.fn>;
const mockPost = api.post as ReturnType<typeof vi.fn>;

describe.each([
  { directory: "universities", addTitle: "toastSaveUniversity" },
  { directory: "degrees", addTitle: "toastAddDegree" },
] as const)("DirectoryPicker, $directory", ({ directory, addTitle }) => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.useFakeTimers();
    resetServerStateForTests();
    sessionStatus = "unauthenticated";
    mockGet.mockReset().mockResolvedValue({ [directory]: [] });
    mockPost.mockReset();
    toastError.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  async function openAndSearch(query: string) {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await act(async () =>
      root.render(<DirectoryPicker directory={directory} value="" onChange={vi.fn()} />),
    );
    await user.type(container.querySelector("input") as HTMLInputElement, query);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    return user;
  }

  it("does not offer an anonymous caller the authenticated proposal mutation", async () => {
    await openAndSearch("New University");

    expect(document.body.textContent).not.toContain("addQuotedInline");
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("uses the credentialed API client and treats a lost session as a sign-in problem", async () => {
    sessionStatus = "authenticated";
    const user = await openAndSearch("New University");
    mockPost.mockRejectedValue(new ApiError(401, "unauthorized", "Unauthorized"));

    await act(async () =>
      user.click(
        [...container.querySelectorAll("button")].find((button) =>
          button.textContent?.includes("addQuotedInline"),
        ) as HTMLButtonElement,
      ),
    );

    expect(mockPost).toHaveBeenCalledWith(`/api/public/${directory}/propose`, {
      name: "New University",
    });
    expect(toastError).toHaveBeenCalledWith("signIn", addTitle);
  });

  it("replaces an incorrect selection with an existing entry without proposing a row", async () => {
    const onChange = vi.fn();
    mockGet.mockResolvedValue({
      [directory]: [
        { id: 1, name: "Wrong University" },
        { id: 2, name: "Correct University" },
      ],
    });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await act(async () =>
      root.render(
        <DirectoryPicker
          directory={directory}
          value="1"
          onChange={onChange}
          allowPropose={false}
        />,
      ),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });

    await user.click(
      [...container.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("Correct University"),
      ) as HTMLButtonElement,
    );

    expect(onChange).toHaveBeenCalledWith("2");
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("sends one proposal when the option is pressed twice", async () => {
    sessionStatus = "authenticated";
    const user = await openAndSearch("New University");
    let finish!: (entry: { id: number; name: string }) => void;
    mockPost.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const add = [...container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("addQuotedInline"),
    ) as HTMLButtonElement;

    await act(async () => user.click(add));
    await act(async () => user.click(add));
    await act(async () => finish({ id: 3, name: "New University" }));

    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  it("offers Retry and no proposal when the search fails", async () => {
    sessionStatus = "authenticated";
    mockGet.mockRejectedValue(new Error("offline"));
    await openAndSearch("New University");

    expect(container.textContent).toContain("couldNotLoad");
    expect(container.textContent).toContain("retry");
    expect(container.textContent).not.toContain("addQuotedInline");
  });

  describe("selected label", () => {
    const show = (value: string) =>
      act(async () =>
        root.render(
          <DirectoryPicker directory={directory} value={value} onChange={() => {}} disabled />,
        ),
      );
    const label = () => container.querySelector("[role=combobox]")?.textContent;

    it("follows the value forward, back and to an empty answer", async () => {
      mockGet.mockImplementation((_path, { query }) =>
        Promise.resolve({
          [directory]: query.ids ? [{ id: Number(query.ids), name: `Entry ${query.ids}` }] : [],
        }),
      );
      for (const value of ["1", "2", "1"]) {
        await show(value);
        expect(label()).toBe(`Entry ${value}`);
      }
      await show("");
      expect(label()).toMatch(/^select.*Placeholder$/);
    });

    it("ignores a late lookup from the previous value", async () => {
      let finishFirst!: (result: Record<string, { id: number; name: string }[]>) => void;
      mockGet.mockImplementation((_path, { query }) =>
        query.ids === "1"
          ? new Promise((resolve) => {
              finishFirst = resolve;
            })
          : Promise.resolve({ [directory]: query.ids ? [{ id: 2, name: "Second" }] : [] }),
      );
      await show("1");
      await show("2");
      expect(label()).toBe("Second");
      await act(async () => finishFirst({ [directory]: [{ id: 1, name: "First" }] }));
      expect(label()).toBe("Second");
    });

    it("falls back to the number when the lookup fails", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      mockGet.mockRejectedValue(new Error("offline"));
      await show("7");
      expect(label()).toMatch(/NumberFallback$/);
    });
  });
});
