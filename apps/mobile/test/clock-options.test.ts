import { Settings } from "react-native";
import { clockOptions } from "@/lib/clock-options";

const settings = (values: Record<string, unknown>) =>
  jest.spyOn(Settings, "get").mockImplementation((key: string) => values[key]);

describe("clockOptions (H55)", () => {
  afterEach(() => jest.restoreAllMocks());

  it("follows the 24-hour switch over the region", () => {
    settings({ AppleLocale: "en_US", AppleICUForce24HourTime: true });
    expect(clockOptions({ hour: "2-digit" })).toEqual({ hour: "2-digit", hourCycle: "h23" });
  });

  it("follows the region when the switch was never touched", () => {
    settings({ AppleLocale: "en_US" });
    expect(clockOptions({ hour: "2-digit" }).hourCycle).toBe("h12");
    jest.restoreAllMocks();
    settings({ AppleLocale: "es_ES" });
    expect(clockOptions({ hour: "2-digit" }).hourCycle).toBe("h23");
  });

  it("leaves dates and an explicit cycle alone", () => {
    settings({ AppleICUForce12HourTime: true });
    expect(clockOptions({ day: "numeric" })).toEqual({ day: "numeric" });
    expect(clockOptions({ hour: "numeric", hourCycle: "h23" }).hourCycle).toBe("h23");
  });
});
