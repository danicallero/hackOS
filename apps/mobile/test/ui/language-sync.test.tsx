import { act } from "@testing-library/react-native";
import { AppState, Settings, Text } from "react-native";
import { renderMobile } from "./render";

const mockApiFetch = jest.fn();
const mockRefetch = jest.fn();
let mockMe: { id: number; language: string } | null;
let mockOffline = false;

jest.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: mockMe, offline: mockOffline, refetch: mockRefetch }),
}));

import { LanguageSync } from "@/components/language-sync";
import { useLocale } from "@/lib/i18n";
import { notifySignOut } from "@/lib/sign-out-events";

let stored: Record<string, unknown>;
let shown: string;

function Shown() {
  shown = useLocale().language;
  return <Text>{shown}</Text>;
}

const mount = () =>
  renderMobile(
    <>
      <LanguageSync />
      <Shown />
    </>,
  );

beforeEach(() => {
  stored = { AppleLanguages: ["en-US"] };
  mockOffline = false;
  mockApiFetch.mockReset().mockResolvedValue({});
  mockRefetch.mockReset().mockResolvedValue(null);
  jest.spyOn(Settings, "get").mockImplementation((key: string) => stored[key]);
  jest.spyOn(Settings, "set").mockImplementation((values: object) => {
    Object.assign(stored, values);
  });
});
afterEach(() => jest.restoreAllMocks());

describe("LanguageSync (H7, #1918)", () => {
  it("gives iOS the account's language on a phone set to another one", async () => {
    mockMe = { id: 1, language: "es" };
    await mount();
    expect(shown).toBe("es");
    expect(stored.AppleLanguages).toEqual(["es"]);
    expect(mockApiFetch).not.toHaveBeenCalled();
  });

  it("saves a language picked in iOS Settings to the account", async () => {
    mockMe = { id: 1, language: "es" };
    stored = { AppleLanguages: ["gl-ES"], hackosAppliedLanguage: "es" };
    await mount();
    expect(shown).toBe("gl");
    expect(mockApiFetch).toHaveBeenCalledWith(
      "/api/me",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ language: "gl" }) }),
    );
    expect(mockRefetch).toHaveBeenCalledTimes(1);
    expect(stored.AppleLanguages).toEqual(["gl", "es"]);
  });

  it("keeps the choice and tries again when saving it fails", async () => {
    const listeners: ((state: string) => void)[] = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      listeners.push(listener as (state: string) => void);
      return { remove: () => {} } as ReturnType<typeof AppState.addEventListener>;
    });
    jest.spyOn(console, "warn").mockImplementation(() => {});
    mockApiFetch.mockRejectedValueOnce(new Error("offline"));
    mockMe = { id: 1, language: "es" };
    stored = { AppleLanguages: ["gl-ES"], hackosAppliedLanguage: "es" };
    await mount();
    expect(shown).toBe("gl");
    expect(stored.hackosAppliedLanguage).toBe("es");
    await act(async () => {
      for (const listener of listeners) listener("active");
    });
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
    expect(stored.hackosAppliedLanguage).toBe("gl");
  });

  it("does not try to save while offline", async () => {
    mockOffline = true;
    mockMe = { id: 1, language: "es" };
    stored = { AppleLanguages: ["gl-ES"], hackosAppliedLanguage: "es" };
    await mount();
    expect(shown).toBe("gl");
    expect(mockApiFetch).not.toHaveBeenCalled();
  });

  it("lets the next account bring its own language", async () => {
    mockMe = { id: 1, language: "es" };
    const view = await mount();
    await act(async () => {
      await notifySignOut();
    });
    mockMe = { id: 2, language: "en" };
    await view.rerender(
      <>
        <LanguageSync />
        <Shown />
      </>,
    );
    expect(shown).toBe("en");
    expect(stored.AppleLanguages).toEqual(["en"]);
    expect(mockApiFetch).not.toHaveBeenCalled();
  });
});
