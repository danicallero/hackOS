import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const me = { id: 7, name: "María José", surname: "Fernández-Villaverde", image: null };

const photo = vi.hoisted(() => ({
  editor: null as { onShown: () => void; onBusyChange: (busy: boolean) => void } | null,
}));
vi.mock("@/components/profile/profile-photo", () => ({
  ProfilePhoto: ({ publicProfile }: { publicProfile: typeof photo.editor }) => {
    photo.editor = publicProfile;
    return null;
  },
}));
vi.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string,
    ) {
      super(message);
    }
  },
  api: { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
  apiUpload: vi.fn(),
}));
vi.mock("@/lib/i18n", () => {
  const t = (key: string) => key;
  return { useLocale: () => ({ t }) };
});
vi.mock("@/lib/session", () => ({ useSessionContext: () => ({ me }) }));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
  showErrorToast: vi.fn(),
}));
vi.mock("@/hooks/use-unsaved-changes-guard", () => ({ useUnsavedChangesGuard: vi.fn() }));
// Minimal useLiveQuery: one read on mount; `live.refetch` stands in for a stream event.
const live = vi.hoisted(() => ({
  refetch: (_trigger?: string) => {},
  args: [] as unknown[],
}));
vi.mock("@/hooks/use-live-query", async () => {
  const React = await import("react");
  return {
    useLiveQuery: (fetcher: () => Promise<unknown>, ...args: unknown[]) => {
      live.args = args;
      const [state, setState] = React.useState<{ data: unknown; error: unknown }>({
        data: null,
        error: null,
      });
      const fetcherRef = React.useRef(fetcher);
      fetcherRef.current = fetcher;
      const refetch = React.useCallback(() => {
        fetcherRef.current().then(
          (data) => setState({ data, error: null }),
          (error) => setState((s) => ({ ...s, error })),
        );
      }, []);
      live.refetch = refetch;
      React.useEffect(() => refetch(), [refetch]);
      return { ...state, loading: false, connected: true, refetch };
    },
  };
});

import { EVENTS } from "@hackos/shared/events";
import {
  DirectoryCard,
  type DirectoryEntry,
  displayName,
  PublicProfileCard,
} from "@/components/profile/public-profile-card";
import { ApiError, api, apiUpload } from "@/lib/api";
import { API_URL } from "@/lib/env";
import { showErrorToast, toast } from "@/lib/toast";

function profile(overrides: Record<string, unknown> = {}, preview: Partial<DirectoryEntry> = {}) {
  return {
    directoryVisible: false,
    showSurname: false,
    showPhoto: false,
    showProject: true,
    showGithub: true,
    headline: null,
    bio: null,
    locationNote: null,
    socials: [],
    shareCv: false,
    cv: null,
    consentedAt: null,
    preview: {
      userId: 7,
      displayName: "María José F.",
      photoUrl: null,
      headline: null,
      bio: null,
      locationNote: null,
      socials: [],
      cvUrl: null,
      projects: [],
      challenges: [],
      ...preview,
    },
    ...overrides,
  };
}

describe("PublicProfileCard", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    vi.mocked(api.get).mockReset();
    vi.mocked(api.put).mockReset();
    vi.mocked(toast.error).mockReset();
    vi.mocked(showErrorToast).mockReset();
  });

  /** A choice card is named by its title; its consequence is the description. */
  const named = (label: string) =>
    [...container.querySelectorAll("button")].find((b) => {
      const title = b.getAttribute("aria-labelledby");
      return (title ? document.getElementById(title)?.textContent : b.textContent) === label;
    });
  const backButton = () =>
    container.querySelector<HTMLButtonElement>("[aria-label=onboardingBack]");
  async function press(label: string) {
    const button = named(label);
    await act(async () => button?.click());
  }
  /** Picks an answer to the opening question, then Continue acts on it. */
  async function choose(label: string) {
    await press(label);
    await press("onboardingContinue");
  }
  const submit = () => container.querySelector<HTMLButtonElement>("button[type=submit]");
  const save = () =>
    act(async () => (container.querySelector("form") as HTMLFormElement).requestSubmit());
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  async function render(node: React.ReactNode) {
    await act(async () => root.render(node));
  }

  const byLabel = (label: string) => {
    const id = [...container.querySelectorAll("label")].find(
      (l) => l.textContent === label,
    )?.htmlFor;
    return id ? document.getElementById(id) : null;
  };

  it("shows the dependent fields disabled, without the preview, while the opt-in is off", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    await render(<PublicProfileCard />);

    expect(container.textContent).toContain("publicProfileVisible");
    expect(container.textContent).toContain("publicProfileAudience");
    expect(container.textContent).toContain("publicProfileShowSurname");
    expect(container.textContent).toContain("publicProfileHeadline");
    expect(container.querySelector<HTMLFieldSetElement>("fieldset[disabled]")).not.toBeNull();
    expect(container.textContent).not.toContain("publicProfilePreview");
  });

  it("takes the GitHub link from the linked account instead of a typed address", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) =>
      path === "/api/me/github"
        ? { configured: true, login: "maria" }
        : profile(
            {
              directoryVisible: true,
              socials: [{ kind: "linkedin", url: "https://linkedin.com/in/maria" }],
            },
            {
              socials: [
                { kind: "linkedin", url: "https://linkedin.com/in/maria" },
                { kind: "github", url: "https://github.com/maria" },
              ],
            },
          ),
    );
    await render(<PublicProfileCard />);
    expect(container.querySelector("a[href='https://github.com/maria']")?.textContent).toBe(
      "@maria",
    );
    expect(container.textContent).not.toContain("githubLinkAccount");
    expect(container.querySelectorAll("[aria-label=publicProfileLinkKind]")).toHaveLength(1);

    const user = userEvent.setup();
    await act(async () => user.click(byLabel("publicProfileShowGithub") as HTMLButtonElement));
    vi.mocked(api.put).mockResolvedValue(profile({ directoryVisible: true, showGithub: false }));
    await save();
    expect(api.put).toHaveBeenCalledWith(
      "/api/me/public-profile",
      expect.objectContaining({ showGithub: false }),
      expect.anything(),
    );
  });

  it("enables the fields once opted in", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    await render(<PublicProfileCard />);
    const user = userEvent.setup();

    await act(async () => user.click(byLabel("publicProfileVisible") as HTMLButtonElement));
    expect(container.textContent).toContain("publicProfileShowPhoto");
    expect(container.querySelector("fieldset[disabled]")).toBeNull();
  });

  it("saves the full settings with an idempotency key and adopts the response", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    vi.mocked(api.put).mockResolvedValue(
      profile({ directoryVisible: true, headline: "Rust" }, { headline: "Rust" }),
    );
    await render(<PublicProfileCard />);
    const user = userEvent.setup();

    await act(async () => user.click(byLabel("publicProfileVisible") as HTMLButtonElement));
    const headline = byLabel("publicProfileHeadline") as HTMLInputElement;
    await act(async () => user.type(headline, "  Rust  "));
    const submit = container.querySelector<HTMLButtonElement>("button[type=submit]");
    expect(submit?.disabled).toBe(false);
    await act(async () => (container.querySelector("form") as HTMLFormElement).requestSubmit());

    expect(api.put).toHaveBeenCalledWith(
      "/api/me/public-profile",
      {
        directoryVisible: true,
        showSurname: false,
        showPhoto: false,
        showProject: true,
        showGithub: true,
        headline: "Rust",
        locationNote: null,
        bio: null,
        socials: [],
        shareCv: false,
      },
      { headers: { "Idempotency-Key": expect.any(String) } },
    );
    expect(container.querySelector("button[type=submit]")).toBeNull();
  });

  it("turns the photo switch on after an upload, keeping the draft and the opt-in", async () => {
    vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true }));
    await render(<PublicProfileCard />);
    const checked = (label: string) => byLabel(label)?.getAttribute("aria-checked");
    const user = userEvent.setup();
    await act(async () => user.type(byLabel("publicProfileHeadline") as HTMLInputElement, "Go"));

    await act(async () => photo.editor?.onBusyChange(true));
    expect(submit()?.disabled).toBe(true);
    await act(async () => {
      photo.editor?.onShown();
      photo.editor?.onBusyChange(false);
    });
    expect(checked("publicProfileShowPhoto")).toBe("true");
    expect((byLabel("publicProfileHeadline") as HTMLInputElement).value).toBe("Go");
    expect(submit()?.disabled).toBe(false);

    vi.mocked(api.put).mockResolvedValue(
      profile({ directoryVisible: true, showPhoto: true, headline: "Go" }),
    );
    await save();
    expect(api.put).toHaveBeenCalledWith(
      "/api/me/public-profile",
      expect.objectContaining({ showPhoto: true, headline: "Go" }),
      expect.anything(),
    );
  });

  it("an upload while the profile is not shared leaves it unshared and nothing to save", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    await render(<PublicProfileCard />);
    await act(async () => photo.editor?.onShown());
    expect(byLabel("publicProfileShowPhoto")?.getAttribute("aria-checked")).toBe("true");
    expect(byLabel("publicProfileVisible")?.getAttribute("aria-checked")).toBe("false");
    expect(submit()).toBeNull();
    expect(api.put).not.toHaveBeenCalled();
  });

  it("explains where-to-find-you by its label and an example, without a helper line", async () => {
    vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true }));
    await render(<PublicProfileCard />);
    const input = byLabel("publicProfileLocation") as HTMLInputElement;
    expect(input.placeholder).toBe("publicProfileLocationPlaceholder");
    expect(input.getAttribute("aria-describedby") ?? "").not.toMatch(/hint/i);
  });

  it("stays hidden without event access", async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiError(403, "forbidden", "Forbidden"));
    await render(<PublicProfileCard />);
    expect(container.textContent).toBe("");
  });

  it("refreshes on the personal stream, not the global directory topic", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    await render(<PublicProfileCard />);
    expect(live.args.slice(0, 2)).toEqual(["personal", [EVENTS.USER_SESSION_CHANGED]]);
  });

  it("locks the fields while saving so no edit is lost", async () => {
    vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true }));
    const put = deferred<ReturnType<typeof profile>>();
    vi.mocked(api.put).mockReturnValue(put.promise as never);
    await render(<PublicProfileCard />);
    const user = userEvent.setup();

    await act(async () => user.type(byLabel("publicProfileHeadline") as HTMLInputElement, "Go"));
    await save();
    const headline = byLabel("publicProfileHeadline") as HTMLInputElement;
    expect(headline.matches(":disabled")).toBe(true);
    expect(byLabel("publicProfileShowPhoto")?.matches(":disabled")).toBe(true);

    await act(async () =>
      put.resolve(profile({ directoryVisible: true, headline: "Go" }, { headline: "Go" })),
    );
    expect(headline.matches(":disabled")).toBe(false);
    expect(headline.value).toBe("Go");
    expect(submit()).toBeNull();
  });

  it("ignores a read that started before a save and lands after it", async () => {
    vi.mocked(api.get).mockResolvedValueOnce(profile({ directoryVisible: true }));
    await render(<PublicProfileCard />);
    const stale = deferred<ReturnType<typeof profile>>();
    vi.mocked(api.get).mockReturnValueOnce(stale.promise as never);
    await act(async () => live.refetch());

    vi.mocked(api.put).mockResolvedValue(
      profile({ directoryVisible: true, headline: "New" }, { headline: "New" }),
    );
    const user = userEvent.setup();
    await act(async () => user.type(byLabel("publicProfileHeadline") as HTMLInputElement, "New"));
    await save();
    await act(async () => stale.resolve(profile({ directoryVisible: true, headline: "Old" })));

    expect((byLabel("publicProfileHeadline") as HTMLInputElement).value).toBe("New");

    vi.mocked(api.get).mockResolvedValueOnce(
      profile({ directoryVisible: true, headline: "Later" }),
    );
    await act(async () => live.refetch());
    expect((byLabel("publicProfileHeadline") as HTMLInputElement).value).toBe("Later");
  });

  it("shows a load failure in place with a retry instead of a toast", async () => {
    vi.mocked(api.get).mockRejectedValueOnce(new ApiError(500, "internal", "Server down"));
    await render(<PublicProfileCard />);

    expect(container.querySelector("[role=alert]")?.textContent).toContain("apiErrorServer");
    expect(toast.error).not.toHaveBeenCalled();
    expect(showErrorToast).not.toHaveBeenCalled();

    vi.mocked(api.get).mockResolvedValueOnce(profile());
    const retry = [...container.querySelectorAll("button")].find((b) => b.textContent === "retry");
    await act(async () => retry?.click());
    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(container.textContent).toContain("publicProfileVisible");
  });

  it("does not count or publish hidden fields while the opt-in is off", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    await render(<PublicProfileCard />);
    const user = userEvent.setup();

    await act(async () => user.click(byLabel("publicProfileVisible") as HTMLButtonElement));
    await act(async () => user.type(byLabel("publicProfileHeadline") as HTMLInputElement, "Hi"));
    await act(async () => user.click(byLabel("publicProfileVisible") as HTMLButtonElement));
    expect(submit()).toBeNull();
  });

  it("turning the opt-in off keeps the stored public text", async () => {
    vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true, headline: "Rust" }));
    vi.mocked(api.put).mockResolvedValue(profile({ headline: "Rust" }));
    await render(<PublicProfileCard />);
    const user = userEvent.setup();

    const headline = byLabel("publicProfileHeadline") as HTMLInputElement;
    await act(async () => user.clear(headline));
    await act(async () => user.type(headline, "Secret"));
    await act(async () => user.click(byLabel("publicProfileVisible") as HTMLButtonElement));
    expect(submit()?.disabled).toBe(false);
    await save();

    expect(api.put).toHaveBeenCalledWith(
      "/api/me/public-profile",
      expect.objectContaining({ directoryVisible: false, headline: "Rust" }),
      expect.anything(),
    );
  });

  it("keeps a newly added empty link with an otherwise unchanged linked GitHub profile", async () => {
    vi.mocked(api.get).mockImplementation(async (path: string) =>
      path === "/api/me/github"
        ? { configured: true, login: "maria" }
        : profile({ directoryVisible: true }),
    );
    await render(<PublicProfileCard />);
    const user = userEvent.setup();
    const add = () =>
      [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "publicProfileAddLink",
      ) as HTMLButtonElement;
    await act(async () => user.click(add()));
    const urls = container.querySelectorAll<HTMLInputElement>(
      "input[aria-label=publicProfileLinkUrl]:not([readonly])",
    );
    expect(urls).toHaveLength(1);
    expect(submit()).toBeNull();
    await act(async () => user.type(urls[0] as HTMLInputElement, "maria"));
    expect(submit()?.disabled).toBe(false);
  });

  it("saves the bio and links, skipping empty link rows", async () => {
    vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true }));
    vi.mocked(api.put).mockResolvedValue(profile({ directoryVisible: true }));
    await render(<PublicProfileCard />);
    const user = userEvent.setup();

    await act(async () => user.type(byLabel("publicProfileBio") as HTMLTextAreaElement, "Hi"));
    const addLink = () =>
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "publicProfileAddLink",
      ) as HTMLButtonElement;
    await act(async () => user.click(addLink()));
    await act(async () => user.click(addLink()));
    const urls = container.querySelectorAll<HTMLInputElement>(
      "input[aria-label=publicProfileLinkUrl]:not([readonly])",
    );
    expect(urls).toHaveLength(2);
    await act(async () => user.type(urls[0] as HTMLInputElement, " maria "));
    expect((urls[0] as HTMLInputElement).value).toBe("maria");
    await save();

    expect(api.put).toHaveBeenCalledWith(
      "/api/me/public-profile",
      expect.objectContaining({
        bio: "Hi",
        socials: [{ kind: "linkedin", url: "https://linkedin.com/in/maria" }],
      }),
      expect.anything(),
    );
  });

  it("removes a link row and stops offering more after six", async () => {
    const socials = Array.from({ length: 6 }, (_, i) => ({
      kind: "other",
      url: `https://example.com/${i}`,
    }));
    vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true, socials }));
    await render(<PublicProfileCard />);
    const buttons = () => [...container.querySelectorAll("button")];
    expect(buttons().some((b) => b.textContent === "publicProfileAddLink")).toBe(false);

    const user = userEvent.setup();
    const removeLink = container.querySelector<HTMLButtonElement>(
      "button[aria-label=publicProfileRemoveLink]",
    );
    await act(async () => user.click(removeLink as HTMLButtonElement));
    expect(
      container.querySelectorAll("input[aria-label=publicProfileLinkUrl]:not([readonly])"),
    ).toHaveLength(5);
    expect(buttons().some((b) => b.textContent === "publicProfileAddLink")).toBe(true);
    expect(submit()?.disabled).toBe(false);
  });

  it("keeps participant wording to participants: no project, no CV and a neutral prompt (H56)", async () => {
    Object.assign(me, { attendanceKind: "sponsor" });
    try {
      vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true }));
      await render(<PublicProfileCard />);
      expect(container.querySelector("input[type=file]")).toBeNull();
      expect(container.textContent).not.toContain("publicProfileShowProject");
      expect(container.textContent).toContain("publicProfileHeadlineWork");
    } finally {
      Object.assign(me, { attendanceKind: undefined });
    }
  });

  it("uploads a CV on its own and only then offers to share it", async () => {
    vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true }));
    const withCv = profile({
      directoryVisible: true,
      cv: { filename: "maria.pdf", uploadedAt: "2026-10-10T10:00:00.000Z", source: "upload" },
    });
    vi.mocked(apiUpload).mockResolvedValue(withCv);
    await render(<PublicProfileCard />);
    expect(byLabel("publicProfileShareCv")).toBeNull();

    const input = container.querySelector<HTMLInputElement>("input[type=file]");
    const file = new File(["%PDF-1.7"], "maria.pdf", { type: "application/pdf" });
    const user = userEvent.setup();
    await act(async () => user.upload(input as HTMLInputElement, file));

    expect(apiUpload).toHaveBeenCalledWith("/api/me/public-profile/cv", expect.any(FormData));
    expect(container.textContent).toContain("maria.pdf");
    expect(byLabel("publicProfileShareCv")).not.toBeNull();
    // The file saved itself; the form has nothing new to save.
    expect(submit()).toBeNull();
  });

  it("offers one empty link in the journey that can be removed and is never saved (H18)", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    vi.mocked(api.put).mockResolvedValue(profile({ directoryVisible: true }));
    await render(<PublicProfileCard onboarding={{ onFinished: vi.fn() }} />);
    await choose("networkingOnboardingSetUp");
    await press("onboardingContinue");
    expect(container.querySelectorAll("[aria-label=publicProfileLinkKind]")).toHaveLength(1);
    await press("networkingOnboardingCreate");
    expect(vi.mocked(api.put).mock.calls[0]?.[1]).toMatchObject({ socials: [] });
  });

  it("explains first, then Set up my profile opens the form and Create saves sharing without an early write", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    const onFinished = vi.fn();
    await render(<PublicProfileCard onboarding={{ onFinished }} />);
    expect(byLabel("publicProfileVisible")).toBeNull();
    expect(container.textContent).toContain("publicProfileWhy3Body");
    expect(api.put).not.toHaveBeenCalled();
    expect(byLabel("publicProfileHeadline")).toBeNull();
    await choose("networkingOnboardingSetUp");
    expect(api.put).not.toHaveBeenCalled();
    expect(byLabel("publicProfileVisible")).toBeNull();
    expect(byLabel("publicProfileHeadline")).not.toBeNull();
    vi.mocked(api.put).mockResolvedValue(profile({ directoryVisible: true }));
    await save();
    expect(api.put).toHaveBeenCalledWith(
      "/api/me/public-profile",
      expect.objectContaining({ directoryVisible: true, completeOnboarding: true }),
      expect.anything(),
    );
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it("walks why, what it shows and about you, and only Create writes", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    const onFinished = vi.fn();
    await render(<PublicProfileCard onboarding={{ onFinished }} />);
    await choose("networkingOnboardingSetUp");
    await press("onboardingContinue");
    expect(api.put).not.toHaveBeenCalled();
    expect(onFinished).not.toHaveBeenCalled();
    expect(container.textContent).toContain("networkingOnboardingCreate");
    vi.mocked(api.put).mockResolvedValue(profile({ directoryVisible: true }));
    await press("networkingOnboardingCreate");
    expect(onFinished).toHaveBeenCalledWith("create");
  });

  it("lets the onboarding add links and saves them with Create", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    const onFinished = vi.fn();
    await render(<PublicProfileCard onboarding={{ onFinished }} />);
    const user = userEvent.setup();
    await choose("networkingOnboardingSetUp");
    await press("onboardingContinue");

    const addLink = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "publicProfileAddLink",
    ) as HTMLButtonElement;
    await act(async () => user.click(addLink));
    const url = container.querySelector<HTMLInputElement>(
      "input[aria-label=publicProfileLinkUrl]:not([readonly])",
    );
    await act(async () => user.type(url as HTMLInputElement, "maria"));
    vi.mocked(api.put).mockResolvedValue(profile({ directoryVisible: true }));
    await press("networkingOnboardingCreate");

    expect(api.put).toHaveBeenCalledWith(
      "/api/me/public-profile",
      expect.objectContaining({
        completeOnboarding: true,
        socials: [{ kind: "linkedin", url: "https://linkedin.com/in/maria" }],
      }),
      expect.anything(),
    );
    expect(onFinished).toHaveBeenCalledWith("create");
  });

  it("asks with a single choice and moves on only once one is picked", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    await render(<PublicProfileCard onboarding={{ onFinished: vi.fn() }} />);
    const radios = [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual(["false", "false"]);
    expect(named("onboardingContinue")?.disabled).toBe(true);
    await press("networkingOnboardingHidden");
    expect(radios.map((radio) => radio.getAttribute("aria-checked"))).toEqual(["false", "true"]);
    expect(named("onboardingContinue")?.disabled).toBe(false);
    expect(api.put).not.toHaveBeenCalled();
    radios[1].focus();
    await act(async () => {
      radios[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    });
    expect(document.activeElement).toBe(radios[0]);
    expect(radios[0].getAttribute("aria-checked")).toBe("true");
  });

  it("the hidden-profile choice records no sharing without a manual toggle", async () => {
    vi.mocked(api.get).mockResolvedValue(profile());
    const onFinished = vi.fn();
    await render(<PublicProfileCard onboarding={{ onFinished }} />);
    expect(byLabel("publicProfileVisible")).toBeNull();
    vi.mocked(api.put).mockResolvedValue(profile());
    await choose("networkingOnboardingHidden");
    expect(api.put).toHaveBeenCalledWith(
      "/api/me/public-profile",
      expect.objectContaining({ directoryVisible: false, completeOnboarding: true }),
      expect.anything(),
    );
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it("can opt out after a failed create without publishing edits or reusing its idempotency key", async () => {
    vi.mocked(api.get).mockResolvedValue(profile({ headline: "Stored headline" }));
    const onFinished = vi.fn();
    await render(<PublicProfileCard onboarding={{ onFinished }} />);
    await choose("networkingOnboardingSetUp");
    const user = userEvent.setup();
    await act(async () =>
      user.type(byLabel("publicProfileHeadline") as HTMLInputElement, " unsaved"),
    );
    vi.mocked(api.put).mockRejectedValueOnce(new Error("Offline"));
    await save();
    expect(onFinished).not.toHaveBeenCalled();
    const createKey = new Headers(vi.mocked(api.put).mock.calls[0][2]?.headers).get(
      "Idempotency-Key",
    );
    vi.mocked(api.put).mockResolvedValue(profile());
    await act(async () => backButton()?.click());
    await choose("networkingOnboardingHidden");
    expect(api.put).toHaveBeenLastCalledWith(
      "/api/me/public-profile",
      expect.objectContaining({
        directoryVisible: false,
        headline: "Stored headline",
        completeOnboarding: true,
      }),
      expect.anything(),
    );
    expect(
      new Headers(vi.mocked(api.put).mock.calls[1][2]?.headers).get("Idempotency-Key"),
    ).not.toBe(createKey);
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it("offers no CV upload during onboarding without an application CV", async () => {
    vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true }));
    await render(<PublicProfileCard onboarding={{ onFinished: vi.fn() }} />);
    expect(container.textContent).not.toContain("uploadCv");
    expect(container.textContent).not.toContain("publicProfileCv");
    expect(container.querySelector("input[type=file]")).toBeNull();
  });

  it("reopens a published profile on its fields and saves it without asking again", async () => {
    vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true }));
    const onFinished = vi.fn();
    await render(<PublicProfileCard onboarding={{ onFinished, published: true }} />);
    expect(container.textContent).not.toContain("networkingOnboardingQuestion");
    expect(backButton()).toBeNull();
    await press("onboardingContinue");
    vi.mocked(api.put).mockResolvedValue(profile({ directoryVisible: true }));
    await press("onboardingContinue");
    expect(onFinished).toHaveBeenCalledWith("create");
  });

  it("uses the application CV read-only during onboarding, with sharing still optional", async () => {
    vi.mocked(api.get).mockResolvedValue(
      profile({
        directoryVisible: true,
        cv: {
          filename: "application-cv.pdf",
          uploadedAt: "2026-10-10T10:00:00.000Z",
          source: "application",
        },
      }),
    );
    const onFinished = vi.fn();
    await render(<PublicProfileCard onboarding={{ onFinished }} />);
    await choose("networkingOnboardingSetUp");
    expect(container.textContent).toContain("application-cv.pdf");
    expect(container.textContent).toContain("cvFromApplication");
    expect(container.querySelector("input[type=file]")).toBeNull();
    const labels = [...container.querySelectorAll("button")].map((button) => button.textContent);
    expect(labels).not.toContain("uploadCv");
    expect(labels).not.toContain("replaceCv");
    expect(labels).not.toContain("removeCv");
    expect(byLabel("publicProfileShareCv")).not.toBeNull();
    vi.mocked(api.put).mockResolvedValue(profile({ directoryVisible: true, shareCv: true }));
    await act(async () => (byLabel("publicProfileShareCv") as HTMLButtonElement).click());
    await save();
    expect(api.put).toHaveBeenCalledWith(
      "/api/me/public-profile",
      expect.objectContaining({ shareCv: true, completeOnboarding: true }),
      expect.anything(),
    );
    expect(onFinished).toHaveBeenCalledOnce();
  });

  it("shows a CV from the application without upload controls", async () => {
    vi.mocked(api.get).mockResolvedValue(
      profile({
        directoryVisible: true,
        cv: {
          filename: "maria.pdf",
          uploadedAt: "2026-10-10T10:00:00.000Z",
          source: "application",
        },
      }),
    );
    await render(<PublicProfileCard />);
    expect(container.textContent).toContain("maria.pdf");
    expect(container.textContent).toContain("cvFromApplication");
    // The file name opens the owner's CV in the viewer instead of a new tab.
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    const fileButton = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "maria.pdf",
    );
    await act(async () => fileButton?.click());
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/api/me/public-profile/cv`,
      expect.objectContaining({ credentials: "include" }),
    );
    vi.unstubAllGlobals();
    expect(container.querySelector("input[type=file]")).toBeNull();
    const labels = [...container.querySelectorAll("button")].map((b) => b.textContent);
    expect(labels).not.toContain("replaceCv");
    expect(labels).not.toContain("removeCv");
    expect(byLabel("publicProfileShareCv")).not.toBeNull();
  });

  it("refuses a non-PDF CV before uploading", async () => {
    vi.mocked(apiUpload).mockReset();
    vi.mocked(api.get).mockResolvedValue(profile({ directoryVisible: true }));
    await render(<PublicProfileCard />);
    const input = container.querySelector<HTMLInputElement>("input[type=file]");
    const user = userEvent.setup({ applyAccept: false });
    await act(async () =>
      user.upload(input as HTMLInputElement, new File(["x"], "cv.png", { type: "image/png" })),
    );
    expect(apiUpload).not.toHaveBeenCalled();
    expect(container.querySelector("[role=alert]")?.textContent).toBe("cvFileHint");
  });
});

describe("displayName", () => {
  it("abbreviates the surname by code point, like the API", () => {
    expect(displayName({ name: " Ada ", surname: " 𝒵eta " }, false)).toBe("Ada 𝒵.");
    expect(displayName({ name: "Ada", surname: "  " }, false)).toBe("Ada");
  });
});

describe("DirectoryCard", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const entry: DirectoryEntry = {
    userId: 7,
    displayName: "María José F.",
    photoUrl: null,
    headline: null,
    bio: null,
    locationNote: null,
    socials: [],
    cvUrl: null,
    projects: [],
    challenges: [],
  };

  it("shows only the name when nothing else is public", () => {
    act(() => root.render(<DirectoryCard entry={entry} />));
    expect(container.querySelector("ul")).toBeNull();
    expect(container.textContent).toBe("María José F.");
  });

  it("labels every directory entry as a project for assistive technology", () => {
    act(() =>
      root.render(
        <DirectoryCard
          entry={{
            ...entry,
            projects: [{ kind: "project", id: 1, name: "Very long project name" }],
            challenges: [{ id: 1, name: "Best use of open data" }],
          }}
        />,
      ),
    );
    expect(container.querySelectorAll("li")).toHaveLength(1);
    expect(container.textContent).toContain("Very long project name");
    expect(container.textContent).toContain("publicProfileProject: Very long project name");

    const many = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, name: `Challenge ${i + 1}` }));
    act(() =>
      root.render(
        <DirectoryCard
          entry={{
            ...entry,
            projects: [{ kind: "workGroup", id: 2, name: "Group" }],
            challenges: many,
          }}
        />,
      ),
    );
    expect(container.querySelectorAll("li")).toHaveLength(6);
    expect(container.textContent).toContain("publicProfileProject: Group");
  });

  it("shows the bio, links and CV through the authenticated API", async () => {
    act(() =>
      root.render(
        <DirectoryCard
          entry={{
            ...entry,
            photoUrl: "/api/users/7/photo?v=abc",
            bio: "Line one\nLine two",
            socials: [{ kind: "github", url: "https://github.com/maria/" }],
            cvUrl: "/api/directory/7/cv",
          }}
        />,
      ),
    );
    expect(container.textContent).toContain("Line one\nLine two");
    const link = container.querySelector<HTMLAnchorElement>("a[href='https://github.com/maria/']");
    expect(link?.textContent).toBe("socialGithub: github.com/maria");
    expect(link?.rel).toContain("noopener");
    // The CV opens in the in-app viewer, read with the session cookie.
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    const viewCv = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "viewCv",
    );
    expect(container.querySelector("a[href$='/cv']")).toBeNull();
    await act(async () => viewCv?.click());
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/api/directory/7/cv`,
      expect.objectContaining({ credentials: "include" }),
    );
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    vi.unstubAllGlobals();
  });
});
