import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import { RepresentativeInvites } from "./representative-invites";

const copy = vi.fn();
vi.mock("@/hooks/use-copy-to-clipboard", () => ({ useCopyToClipboard: () => copy }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn() },
}));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn() } }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
const link = {
  id: 12,
  token: "token",
  expiresAt: "2027-01-01T00:00:00.000Z",
  remainingRedeems: 10,
};
let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  vi.clearAllMocks();
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(() => {
  act(() => root.unmount());
  node.remove();
});
const button = (text: string) =>
  [...document.querySelectorAll("button")].find((item) => item.textContent === text);
const click = async (text: string) => {
  const item = button(text);
  expect(item).toBeDefined();
  await act(async () => {
    await userEvent.setup().click(item!);
  });
};
const render = (atLimit = false) =>
  act(async () => root.render(<RepresentativeInvites enterpriseId={7} atLimit={atLimit} />));

describe("representative invitations (H43)", () => {
  it("creates, copies and withdraws a company link", async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([link])
      .mockResolvedValueOnce([]);
    vi.mocked(api.post).mockResolvedValue({});
    await render();
    await click("createLink");
    await click("copyInviteLink");
    expect(copy).toHaveBeenCalledWith(`${window.location.origin}/claim-account?token=token`);
    await click("withdrawLink");
    expect(document.body.textContent).toContain("withdrawLinkDesc");
    await click("cancel");
    expect(api.post).toHaveBeenCalledTimes(1);
    await click("withdrawLink");
    await click("withdrawLink");
    expect(api.post).toHaveBeenCalledWith("/api/enterprises/7/invite-links/12/withdraw");
    expect(api.post).toHaveBeenCalledWith("/api/enterprises/7/invite-links");
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });
  it.each([
    [403, false],
    [500, true],
  ])("offers retry for status %s only when transient", async (status, retry) => {
    vi.mocked(api.get).mockRejectedValue(new ApiError(status as number, "error", "error"));
    await render();
    expect(Boolean(button("retry"))).toBe(retry);
  });
  it("explains why a link cannot be created at the representative limit", async () => {
    vi.mocked(api.get).mockResolvedValue([link]);
    await render(true);
    expect(button("createLink")?.disabled).toBe(true);
    expect(document.body.textContent).toContain("representativeLimitReached");
    expect(button("withdrawLink")?.disabled).toBe(false);
  });
});
