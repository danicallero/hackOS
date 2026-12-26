import { SCAN_LOG_ROUTES } from "./scan-log-navigation";

describe("scan log navigation", () => {
  it("opens history on top of the screen it came from", () => {
    expect(SCAN_LOG_ROUTES.account).toBe("/(tabs)/others/scan-log");
    expect(SCAN_LOG_ROUTES.scanner).toBe("/scan/scan-log");
  });
});
