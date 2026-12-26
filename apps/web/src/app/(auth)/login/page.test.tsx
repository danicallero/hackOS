import { afterEach, describe, expect, it, vi } from "vitest";
import { router } from "@/test/navigation-mock";
import { json, type SentRequest } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";
import LoginPage from "./page";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const { net } = screen;
const LOOKUP = "GET /api/invites/lookup";
const SIGN_IN = "POST /api/auth/sign-in/email";

afterEach(() => {
  router.replace.mockClear();
});

async function open(next?: string) {
  window.history.replaceState(
    null,
    "",
    next ? `/login?next=${encodeURIComponent(next)}` : "/login",
  );
  await screen.open(<LoginPage />, [], null);
  await screen.find("button", text("signIn"));
}

const createHref = async () =>
  (await screen.find("link", text("createAccount"))).getAttribute("href");

describe("login from an invite (H9, H10)", () => {
  it("names the company and creates the account through the same claim", async () => {
    const claim = "/claim-account?token=abc";
    net.reply(LOOKUP, { enterpriseName: "ACME", expired: false });
    await open(claim);
    expect(net.requests(LOOKUP).map(({ query }) => query)).toEqual([{ token: "abc" }]);
    expect(pageText()).toContain(text("inviteLinkAddsEnterprise", { enterprise: "ACME" }));
    expect(await createHref()).toBe(claim);
  });

  it("goes to the public sign-up otherwise", async () => {
    await open("/event");
    expect(net.requests(LOOKUP)).toEqual([]);
    expect(await createHref()).toBe("/signup?next=%2Fevent");
  });
});

describe("signing in (H4, H8)", () => {
  async function submit(answer: () => Response) {
    net.reply(SIGN_IN, answer);
    await screen.type(text("email"), "sample@example.test");
    await screen.type(text("password"), "Sample-pass-1");
    await screen.click("button", text("signIn"));
  }
  const sent = () => net.requests(SIGN_IN).map(({ body }: SentRequest) => body);

  it("opens the page asked for once the account is recognised", async () => {
    await open("/inbox");
    await submit(() => {
      net.reply("GET /api/me", { id: 1, language: "en", capabilities: [], hasEventAccess: true });
      return json({ user: { id: "1" } });
    });
    await screen.until(() => expect(router.replace).toHaveBeenCalledWith("/inbox"));
    expect(sent()).toEqual([{ email: "sample@example.test", password: "Sample-pass-1" }]);
  });

  it.each([
    [401, "INVALID_EMAIL_OR_PASSWORD", "incorrectCredentials"],
    [403, "EMAIL_NOT_VERIFIED", "emailNotVerified"],
    [500, "INTERNAL", "couldNotSignIn"],
  ] as const)("explains a %s %s and stays", async (status, code, message) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await open();
    await submit(() => json({ code, message: "server words" }, status));
    await screen.shows(text(message));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("says an account is being removed (H54)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await open();
    const error = { code: "forbidden", details: { code: "account_removal_pending" } };
    await submit(() => json({ error }, 403));
    await screen.shows(text("accountBeingRemoved"));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("asks for the password before sending anything", async () => {
    await open();
    await screen.type(text("email"), "sample@example.test");
    await screen.click("button", text("signIn"));
    await screen.shows(text("required"));
    expect(sent()).toEqual([]);
  });
});
