import { Settings } from "react-native";
import { deviceUses24Hour, formatClock, pickerLocale } from "@/lib/clock-options";

const settings = (values: Record<string, unknown>) =>
  jest.spyOn(Settings, "get").mockImplementation((key: string) => values[key]);
const AT = "2026-10-12T15:05:00.000Z";
const TIME = { hour: "2-digit", minute: "2-digit" } as const;

describe("device clock (H55)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("follows the 24-hour switch over the region, else the region", () => {
    settings({ AppleLocale: "en_US", AppleICUForce24HourTime: true });
    expect(deviceUses24Hour()).toBe(true);
    jest.restoreAllMocks();
    settings({ AppleLocale: "en_US" });
    expect(deviceUses24Hour()).toBe(false);
    jest.restoreAllMocks();
    settings({ AppleLocale: "es_ES" });
    expect(deviceUses24Hour()).toBe(true);
  });

  it("writes the clock itself, whatever the app language prefers", () => {
    settings({ AppleICUForce24HourTime: true });
    expect(formatClock(AT, "UTC", "en", TIME)).toBe("15:05");
    expect(formatClock(AT, "UTC", "en", { day: "numeric", month: "short", ...TIME })).toBe(
      "Oct 12, 15:05",
    );
    jest.restoreAllMocks();
    settings({ AppleICUForce12HourTime: true });
    expect(formatClock(AT, "UTC", "es", TIME)).toBe("3:05 PM");
  });

  it("leaves dates alone", () => {
    settings({ AppleICUForce24HourTime: true });
    expect(formatClock(AT, "UTC", "en", { day: "numeric" })).toBe("12");
  });

  it("gives native pickers the app's language with the phone's region and clock", () => {
    settings({ AppleLocale: "en_US@rg=eszzzz", AppleICUForce24HourTime: true });
    expect(pickerLocale("gl")).toBe("gl_US@rg=eszzzz;hours=h23");
    jest.restoreAllMocks();
    settings({ AppleLocale: "zh-Hans_ES", AppleICUForce12HourTime: true });
    expect(pickerLocale("es")).toBe("es_ES@hours=h12");
    jest.restoreAllMocks();
    settings({});
    expect(pickerLocale("en")).toBe("en");
  });
});
