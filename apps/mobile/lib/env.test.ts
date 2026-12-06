import { storeUrl } from "./env";

describe("storeUrl (#999)", () => {
  it("opens the published App Store record without any build variable", () => {
    expect(storeUrl("ios")).toBe("itms-apps://apps.apple.com/app/id6790912214");
  });

  it("uses the deployment's own App Store ID when one is given, and the website when it is not a number", () => {
    expect(storeUrl("ios", "123")).toBe("itms-apps://apps.apple.com/app/id123");
    expect(storeUrl("ios", "not-an-id")).toMatch(/^https?:\/\//);
  });

  it("opens the Play Store listing on Android", () => {
    expect(storeUrl("android")).toBe("market://details?id=com.hackudc.os");
  });
});
