import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import UnsubscribePage from "./page";

const { post, t } = vi.hoisted(() => ({ post: vi.fn(), t: (key: string) => key }));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { post },
}));

let container: HTMLDivElement;
let root: Root;

async function open(hash: string) {
  window.history.replaceState(null, "", `/unsubscribe${hash}`);
  await act(async () => root.render(<UnsubscribePage />));
}

function button(label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll("button")].find((node) => node.textContent === label);
}

async function press(label: string) {
  await act(async () => button(label)?.click());
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  post.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("unsubscribe page (H51)", () => {
  it("does nothing until the button is pressed, and takes the token out of the address", async () => {
    await open("#token=7.abc");
    expect(container.querySelector("h1")?.textContent).toBe("unsubscribeTitle");
    expect(window.location.hash).toBe("");
    expect(post).not.toHaveBeenCalled();

    post.mockResolvedValue({ subscribed: false });
    await press("unsubscribeAction");
    expect(post).toHaveBeenCalledWith("/api/unsubscribe", { token: "7.abc" });
    expect(container.querySelector("h1")?.textContent).toBe("unsubscribedTitle");
    expect(document.activeElement).toBe(container.querySelector("h1"));
  });

  it("undoes it, or says where to turn it on when the undo is closed", async () => {
    await open("#token=7.abc");
    post.mockResolvedValue({ subscribed: false });
    await press("unsubscribeAction");
    await press("undo");
    expect(post).toHaveBeenLastCalledWith("/api/unsubscribe/undo", { token: "7.abc" });
    expect(container.textContent).toContain("unsubscribeUndoClosed");
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/inbox/preferences");

    act(() => root.unmount());
    root = createRoot(container);
    await open("#token=7.abc");
    await press("unsubscribeAction");
    post.mockResolvedValue({ subscribed: true });
    await press("undo");
    expect(container.querySelector("h1")?.textContent).toBe("resubscribedTitle");
  });

  it("explains a missing or refused link", async () => {
    await open("");
    expect(container.textContent).toContain("apiError_unsubscribe_link_invalid");
    expect(button("unsubscribeAction")).toBeUndefined();

    act(() => root.unmount());
    root = createRoot(container);
    await open("#token=forged");
    post.mockRejectedValue(new ApiError(404, "not_found", "x"));
    await press("unsubscribeAction");
    expect(container.textContent).toContain("apiError_unsubscribe_link_invalid");
  });

  it("keeps the button after a failure that can pass", async () => {
    await open("#token=7.abc");
    post.mockRejectedValue(new ApiError(503, "unavailable", "x"));
    await press("unsubscribeAction");
    expect(container.querySelector("h1")?.textContent).toBe("unsubscribeTitle");
    expect(button("unsubscribeAction")?.disabled).toBe(false);
  });
});
