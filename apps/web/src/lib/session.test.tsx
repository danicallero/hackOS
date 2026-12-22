import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";

vi.mock("../hooks/use-event-source", () => ({ useEventSource: vi.fn() }));

vi.mock("./api", () => ({
  ApiError: class ApiError extends Error {
    status: number;

    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
  api: { get: vi.fn() },
}));

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useEventSource } from "../hooks/use-event-source";
import { ApiError, api } from "./api";
import { SessionProvider, useSessionContext } from "./session";
import { notifySignOut } from "./sign-out-events";
import type { Me } from "./types";
import { getViewedEdition, resetViewedEdition, setViewedEdition } from "./viewed-edition";

const profile = {
  id: 7,
  accountState: "removal_pending",
  removal: {
    status: "pending_exit",
    action: "anonymize",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    canCancel: true,
  },
} as unknown as Me;

function Probe() {
  const { me, status, error, refresh } = useSessionContext();
  return (
    <>
      <span data-testid="status">{status}</span>
      <span data-testid="owner">{me?.id ?? "none"}</span>
      <span data-testid="error">{error?.message ?? "none"}</span>
      <button type="button" onClick={() => void refresh()}>
        refresh
      </button>
    </>
  );
}

describe("web session refresh", () => {
  const dom = setupReactRoot();

  beforeEach(() => {
    vi.mocked(api.get).mockReset().mockResolvedValue(profile);
  });

  async function mountSession({ ticks = 1 } = {}) {
    await act(async () => {
      dom.root.render(
        <SessionProvider>
          <Probe />
        </SessionProvider>,
      );
      for (let tick = 0; tick < ticks; tick++) await Promise.resolve();
    });
  }

  function deferProfile() {
    let resolveRequest!: (value: Me) => void;
    vi.mocked(api.get).mockReturnValueOnce(
      new Promise<Me>((resolve) => {
        resolveRequest = resolve;
      }),
    );
    return resolveRequest;
  }

  const shown = (field: "status" | "owner" | "error") =>
    dom.container.querySelector(`[data-testid="${field}"]`)?.textContent;

  it("keeps a pending-removal session mounted when profile refresh is transiently unavailable", async () => {
    await mountSession();
    expect(shown("status")).toBe("authenticated");
    expect(shown("owner")).toBe("7");

    vi.mocked(api.get).mockRejectedValueOnce(new Error("temporary outage"));
    await act(async () => {
      (dom.container.querySelector("button") as HTMLButtonElement).click();
      await Promise.resolve();
    });

    expect(shown("status")).toBe("authenticated");
    expect(shown("owner")).toBe("7");
    expect(shown("error")).toBe("temporary outage");
  });

  it("coalesces concurrent refreshes into one profile request", async () => {
    const resolveRequest = deferProfile();

    await mountSession();

    await act(async () => {
      (dom.container.querySelector("button") as HTMLButtonElement).click();
      await Promise.resolve();
    });
    expect(api.get).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRequest(profile);
      await Promise.resolve();
    });
    expect(shown("status")).toBe("authenticated");
  });

  it("does not restore account A when sign-out wins a delayed profile request", async () => {
    const resolveRequest = deferProfile();

    await mountSession();
    expect(shown("status")).toBe("loading");

    act(() => notifySignOut());
    expect(shown("status")).toBe("unauthenticated");
    expect(shown("owner")).toBe("none");

    await act(async () => {
      resolveRequest(profile);
      await Promise.resolve();
    });
    expect(shown("status")).toBe("unauthenticated");
    expect(shown("owner")).toBe("none");
  });

  it.each([
    403, 404,
  ])("drops a remembered edition that answers %i and retries /api/me once", async (status) => {
    setViewedEdition("old-edition");
    vi.mocked(api.get)
      .mockReset()
      .mockRejectedValueOnce(
        new (ApiError as unknown as new (status: number, message: string) => Error)(status, "gone"),
      )
      .mockResolvedValueOnce(profile);

    await mountSession({ ticks: 2 });

    expect(api.get).toHaveBeenCalledTimes(2);
    expect(getViewedEdition()).toBeNull();
    expect(shown("status")).toBe("authenticated");
  });

  it("does not retry a 403 when no edition is remembered", async () => {
    resetViewedEdition();
    vi.mocked(api.get)
      .mockReset()
      .mockRejectedValue(
        new (ApiError as unknown as new (status: number, message: string) => Error)(
          403,
          "forbidden",
        ),
      );

    await mountSession({ ticks: 2 });

    expect(api.get).toHaveBeenCalledTimes(1);
    expect(shown("status")).toBe("unauthenticated");
  });

  it("refreshes /api/me when an edition changes", async () => {
    await mountSession();
    const call = vi
      .mocked(useEventSource)
      .mock.calls.filter(([scope]) => scope === domainScope(SSE_TOPICS.IDENTITY))
      .at(-1);
    expect(call?.[1]?.events).toEqual([EVENTS.EDITION_CHANGED]);
    expect(call?.[1]?.enabled).toBe(true);

    vi.useFakeTimers();
    vi.mocked(api.get).mockClear();
    act(() => call?.[1]?.onEvent?.({} as never));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    vi.useRealTimers();
    expect(api.get).toHaveBeenCalledWith("/api/me");
  });
});
