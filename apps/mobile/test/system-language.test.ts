import { Platform, Settings } from "react-native";
import {
  applyLanguageToSystem,
  forgetAppliedLanguage,
  languageChosenInSettings,
  systemLanguage,
} from "@/lib/system-language";

let stored: Record<string, unknown>;
let writes: jest.SpyInstance;

beforeEach(() => {
  stored = {};
  jest.spyOn(Settings, "get").mockImplementation((key: string) => stored[key]);
  writes = jest.spyOn(Settings, "set").mockImplementation((values: object) => {
    Object.assign(stored, values);
  });
});
afterEach(() => jest.restoreAllMocks());

describe("the language iOS runs hackOS in (H7, #1918)", () => {
  it("is the first one hackOS has, or English", () => {
    stored.AppleLanguages = ["fr-FR", "gl-ES", "es-ES"];
    expect(systemLanguage()).toBe("gl");
    stored.AppleLanguages = ["fr-FR"];
    expect(systemLanguage()).toBe("en");
  });

  it("follows the account, with Spanish behind Galician for Apple's own controls", () => {
    stored.AppleLanguages = ["en-US"];
    applyLanguageToSystem("gl");
    expect(stored.AppleLanguages).toEqual(["gl", "es"]);
    expect(languageChosenInSettings()).toBeNull();
    applyLanguageToSystem("es");
    expect(stored.AppleLanguages).toEqual(["es"]);
    writes.mockClear();
    applyLanguageToSystem("es");
    expect(writes).not.toHaveBeenCalled();
  });

  it("reports only a choice made after the account's was applied", () => {
    stored.AppleLanguages = ["gl-ES"];
    expect(languageChosenInSettings()).toBeNull();
    applyLanguageToSystem("es");
    stored.AppleLanguages = ["gl-ES", "en-US"];
    expect(languageChosenInSettings()).toBe("gl");
    forgetAppliedLanguage();
    expect(languageChosenInSettings()).toBeNull();
  });

  it("restores Spanish behind Galician when Galician is picked again in Settings", () => {
    applyLanguageToSystem("gl");
    stored.AppleLanguages = ["gl-ES", "en-US"];
    applyLanguageToSystem("gl");
    expect(stored.AppleLanguages).toEqual(["gl", "es"]);
  });

  it("writes nothing on Android", () => {
    const os = Platform.OS;
    Platform.OS = "android" as typeof os;
    try {
      applyLanguageToSystem("es");
      forgetAppliedLanguage();
      expect(writes).not.toHaveBeenCalled();
      expect(languageChosenInSettings()).toBeNull();
    } finally {
      Platform.OS = os;
    }
  });
});
