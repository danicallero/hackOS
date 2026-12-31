import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ClaimAccountPage from "./page";

// H9/H10
const state = vi.hoisted(() => ({
  MockApiError: class MockApiError extends Error {
    code = "FORBIDDEN";
    details: unknown = undefined;
    constructor(
      public status: number,
      message = "error",
    ) {
      super(message);
    }
  },
  get: vi.fn(),
  post: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  toast: vi.fn(),
  signOut: vi.fn(async () => ({ error: null })),
  refresh: vi.fn(async () => {}),
  session: { status: "unauthenticated", me: null } as {
    status: string;
    me: { email: string; name: string; surname: string; shirtSize: string | null } | null;
  },
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("token=invite-token"),
  useRouter: () => ({ push: state.push, replace: state.replace }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: state.toast } }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string) => key,
    language: "en",
    setLanguage: vi.fn(),
  }),
  LANGS: ["es", "gl", "en"],
  languageName: (language: string) => language,
  pickText: (value: unknown) => String(value),
}));
vi.mock("@/lib/api", () => ({
  ApiError: state.MockApiError,
  api: { get: state.get, post: state.post },
}));
vi.mock("@/lib/auth-client", () => ({
  signIn: { email: vi.fn() },
  signOut: state.signOut,
}));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ ...state.session, refresh: state.refresh }),
}));
vi.mock("@/hooks/use-shirt-sizes", () => ({
  useShirtSizes: () => ({ sizes: ["M"], error: null, reload: vi.fn() }),
}));
vi.mock("@/hooks/use-food-intolerances", () => ({
  useFoodIntolerances: () => ({ intolerances: [], error: null, reload: vi.fn() }),
}));

const lookup = {
  email: null,
  kind: "sponsor",
  enterpriseName: "ACME",
  reusable: true,
  expired: false,
  roleNames: ["Staff"],
  requireShirtSize: false,
  requireDietary: false,
};

let container: HTMLDivElement;
let root: Root;

async function render() {
  await act(async () => {
    root.render(<ClaimAccountPage />);
  });
}

function button(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find((b) =>
    b.textContent?.includes(label),
  );
  if (!found) throw new Error(`no button ${label}`);
  return found;
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  state.get.mockReset().mockResolvedValue(lookup);
  state.post.mockReset();
  state.push.mockReset();
  state.replace.mockReset();
  state.toast.mockReset();
  state.session = { status: "unauthenticated", me: null };
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("claim-account page with an existing account", () => {
  it("offers sign-in that returns to the invite when signed out", async () => {
    await render();
    const link = container.querySelector<HTMLAnchorElement>('a[href^="/login"]');
    expect(link?.getAttribute("href")).toBe(
      `/login?next=${encodeURIComponent("/claim-account?token=invite-token")}`,
    );
    expect(container.querySelector('input[type="password"]')).not.toBeNull();
  });

  it("adds the company to the signed-in account and opens that company's page (H9, H44)", async () => {
    state.session = {
      status: "authenticated",
      me: { email: "me@example.org", name: "Ada", surname: "Lovelace", shirtSize: null },
    };
    state.post.mockResolvedValue({ kind: "sponsor", enterpriseId: 14 });
    await render();
    expect(container.textContent).toContain("me@example.org");
    expect(container.textContent).toContain("inviteJoinEnterprise");
    expect(container.textContent).toContain("inviteLinkAddsRoles");
    expect(container.querySelector('input[type="password"]')).toBeNull();

    await act(async () => button("addToThisAccount").click());
    expect(state.post).toHaveBeenCalledWith("/api/invites/link-account", { token: "invite-token" });
    expect(state.refresh).toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith("inviteLinkedEnterprise");
    expect(state.replace).toHaveBeenCalledExactlyOnceWith(
      "/sponsor-logistics?tab=company&company=14",
    );
    expect(state.push).not.toHaveBeenCalled();
  });

  it("lands on the invitation's destination when it names no company", async () => {
    state.session = {
      status: "authenticated",
      me: { email: "me@example.org", name: "Ada", surname: "Lovelace", shirtSize: null },
    };
    state.get.mockResolvedValue({ ...lookup, kind: "staff", enterpriseName: null });
    state.post.mockResolvedValue({ kind: "staff", enterpriseId: null });
    await render();

    await act(async () => button("addToThisAccount").click());
    expect(state.toast).not.toHaveBeenCalled();
    expect(state.replace).toHaveBeenCalledExactlyOnceWith("/event");
  });

  it("shows the mismatch reason and stays on the page when the API refuses", async () => {
    state.session = {
      status: "authenticated",
      me: { email: "me@example.org", name: "Ada", surname: "Lovelace", shirtSize: null },
    };
    state.post.mockRejectedValue(new state.MockApiError(403));
    await render();

    await act(async () => button("addToThisAccount").click());
    expect(container.textContent).toContain("inviteEmailMismatch");
    expect(state.push).not.toHaveBeenCalled();
  });

  it("lets a signed-in person create a new account instead", async () => {
    state.session = {
      status: "authenticated",
      me: { email: "me@example.org", name: "Ada", surname: "Lovelace", shirtSize: null },
    };
    await render();

    await act(async () => button("createNewAccountInstead").click());
    expect(container.querySelector('input[type="password"]')).not.toBeNull();
    expect(button("addToThisAccount")).toBeTruthy();
  });

  it("only offers sign-out, then login with the invited email, when an email-bound invite meets another account", async () => {
    state.get.mockResolvedValue({ ...lookup, reusable: false, email: "invited@example.org" });
    state.session = {
      status: "authenticated",
      me: { email: "me@example.org", name: "Ada", surname: "Lovelace", shirtSize: null },
    };
    await render();
    expect(container.textContent).toContain("inviteForOtherEmail");
    expect(button("signOutAndSignIn")).toBeTruthy();
    expect(container.querySelectorAll("button")).toHaveLength(1);

    await act(async () => button("signOutAndSignIn").click());
    expect(state.signOut).toHaveBeenCalled();
    expect(state.push).toHaveBeenCalledWith(
      `/login?next=${encodeURIComponent("/claim-account?token=invite-token")}&email=invited%40example.org`,
    );
    expect(state.post).not.toHaveBeenCalled();
  });

  it("links an email-bound invite for the matching account without offering a new one", async () => {
    state.get.mockResolvedValue({ ...lookup, reusable: false, email: "ME@example.org" });
    state.session = {
      status: "authenticated",
      me: { email: "me@example.org", name: "Ada", surname: "Lovelace", shirtSize: null },
    };
    await render();
    expect(button("addToThisAccount")).toBeTruthy();
    expect(() => button("createNewAccountInstead")).toThrow();
  });

  it("opens the dietary details only for an invitee who has restrictions", async () => {
    state.get.mockResolvedValue({ ...lookup, requireDietary: true });
    await render();
    expect(container.querySelector("textarea")).toBeNull();

    const box = container.querySelector<HTMLButtonElement>('button[role="checkbox"]');
    expect(box?.getAttribute("aria-checked")).toBe("false");
    await act(async () => box?.click());
    expect(container.querySelector("textarea")).not.toBeNull();
    await act(async () => box?.click());
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("shows the invited address of an email-bound invite and keeps it fixed", async () => {
    state.get.mockResolvedValue({ ...lookup, reusable: false, email: "invited@example.org" });
    await render();
    const email = container.querySelector<HTMLInputElement>('input[type="email"]');
    expect(email?.value).toBe("invited@example.org");
    expect(email?.readOnly).toBe(true);
  });

  it("asks for the name, then a matching password, then the event answers", async () => {
    state.get.mockResolvedValue({
      ...lookup,
      reusable: false,
      email: "invited@example.org",
      requireShirtSize: true,
    });
    await render();
    const user = userEvent.setup();
    const step = () => {
      const bar = container.querySelector('[role="progressbar"]');
      return Math.round((Number(bar?.getAttribute("aria-valuenow")) * 3) / 100);
    };
    const field = (selector: string, index = 0) =>
      container.querySelectorAll<HTMLInputElement>(selector)[index] as HTMLInputElement;
    expect(container.textContent).toContain("inviteJoinEnterprise");
    await act(async () => user.type(field('input[autocomplete="given-name"]'), "Ada"));
    await act(async () => user.type(field('input[autocomplete="family-name"]'), "Lovelace"));
    await act(async () => button("continue").click());
    expect(step()).toBe(2);
    await act(async () => user.type(field('input[autocomplete="new-password"]'), "Secret123!"));
    await act(async () => user.type(field('input[autocomplete="new-password"]', 1), "Secret124!"));
    await act(async () => button("continue").click());
    expect(container.textContent).toContain("passwordsDontMatch");
    expect(step()).toBe(2);

    await act(async () => user.clear(field('input[autocomplete="new-password"]', 1)));
    await act(async () => user.type(field('input[autocomplete="new-password"]', 1), "Secret123!"));
    await act(async () => button("continue").click());
    expect(step()).toBe(3);
    expect(state.post).not.toHaveBeenCalled();

    await act(async () => button("createAccount").click());
    expect(container.textContent).toContain("shirtSizeRequiredDesc");
    expect(state.post).not.toHaveBeenCalled();
  });

  it("explains that the company reached its representative limit before asking for anything", async () => {
    state.get.mockResolvedValue({ ...lookup, representativeLimitReached: true });
    await render();
    expect(container.textContent).toContain("apiError_representative_limit_reached");
    expect(container.querySelector('input[type="password"]')).toBeNull();
  });

  it("names the representative limit when redemption hits it", async () => {
    state.session = {
      status: "authenticated",
      me: { email: "me@example.org", name: "Ada", surname: "Lovelace", shirtSize: null },
    };
    const conflict = new state.MockApiError(409);
    conflict.code = "CONFLICT";
    conflict.details = { code: "representative_limit_reached" };
    state.post.mockRejectedValue(conflict);
    await render();
    await act(async () => button("addToThisAccount").click());
    expect(container.textContent).toContain("apiError_representative_limit_reached");
  });

  it("omits dietary answers when the sponsor claim did not ask (H7)", async () => {
    state.post.mockResolvedValue({ email: "claim@example.com" });
    await render();
    const user = userEvent.setup();
    const field = (selector: string, index = 0) =>
      container.querySelectorAll<HTMLInputElement>(selector)[index] as HTMLInputElement;
    await act(async () => user.type(field('input[autocomplete="given-name"]'), "Ada"));
    await act(async () => user.type(field('input[autocomplete="family-name"]'), "Lovelace"));
    await act(async () => button("continue").click());
    await act(async () => user.type(field('input[type="email"]'), "claim@example.com"));
    await act(async () => user.type(field('input[autocomplete="new-password"]'), "Secret123!"));
    await act(async () => user.type(field('input[autocomplete="new-password"]', 1), "Secret123!"));
    await act(async () => button("createAccount").click());
    expect(state.post.mock.calls).toEqual([
      [
        "/api/invites/accept",
        {
          token: "invite-token",
          name: "Ada",
          surname: "Lovelace",
          email: "claim@example.com",
          password: "Secret123!",
          language: "en",
        },
      ],
    ]);
  });
});
