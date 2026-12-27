import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import DiscordRolePage from "./page";

// #1420, H43

const ALICE = { id: 1, name: "Alice", surname: null, email: "alice@example.org", image: null };
const session = vi.hoisted(() => ({ me: null as object | null, status: "authenticated" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/session", () => ({ useSessionContext: () => session }));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { post: vi.fn() },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const post = vi.mocked(api.post);
const PATH = "/api/discord/sponsor-role";

describe("asking for the sponsor role in Discord", () => {
  let container: HTMLDivElement;
  let root: Root;

  const open = async (hash = "#token=signed") => {
    window.history.replaceState(null, "", `/discord-role${hash}`);
    await act(async () => root.render(<DiscordRolePage />));
  };
  const confirm = () => container.querySelector("button") as HTMLButtonElement;
  const answer = (role: () => Promise<unknown>) =>
    post.mockImplementation((path) => (path === PATH ? role() : Promise.resolve({ name: "al" })));

  beforeEach(() => {
    Object.assign(session, { me: ALICE, status: "authenticated" });
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it.each([
    ["given", "discordRoleGiven"],
    ["pending", "discordRolePending"],
    ["waiting", "discordRoleWaiting"],
  ])("shows both accounts, asks when confirmed and says it is %s", async (status, title) => {
    answer(async () => ({ status }));
    await open();
    expect(container.textContent).toContain("alice@example.org");
    expect(container.textContent).toContain("@al");
    expect(window.location.hash).toBe("");
    expect(post).not.toHaveBeenCalledWith(PATH, expect.anything());
    await act(async () => confirm().click());
    expect(post).toHaveBeenCalledWith(PATH, { token: "signed" });
    expect(container.textContent).toContain(title);
  });

  it("keeps the link while the person signs in", async () => {
    Object.assign(session, { me: null, status: "unauthenticated" });
    await open();
    expect(post).not.toHaveBeenCalled();
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs.join()).toMatch(/^\/login\?.*discord-role,\/signup\?.*discord-role$/);
    await act(async () => root.unmount());

    Object.assign(session, { me: ALICE, status: "authenticated" });
    answer(async () => ({ status: "given" }));
    root = createRoot(container);
    await open("");
    expect(container.textContent).toContain("@al");
  });

  it("says why it could not be done and stays there", async () => {
    answer(() =>
      Promise.reject(new ApiError(409, "conflict", "x", { code: "discord_account_taken" })),
    );
    await open();
    await act(async () => confirm().click());
    expect(container.textContent).toContain("apiError_discord_account_taken");
    expect(container.textContent).toContain("discordRoleConfirm");
  });

  it("needs a link", async () => {
    await open("");
    expect(container.textContent).toContain("apiError_discord_link_invalid");
    expect(post).not.toHaveBeenCalled();
  });
});
