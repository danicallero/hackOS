const build = (env: Record<string, string>) => {
  const before = process.env;
  process.env = { ...before, ...env };
  try {
    let config: { android: { googleServicesFile?: string } } | undefined;
    jest.isolateModules(() => {
      config = require("../app.config.ts").default({ config: { android: {}, ios: {} } });
    });
    return config;
  } finally {
    process.env = before;
  }
};

describe("a store build of Android can receive push notifications (H50, H51)", () => {
  const store = { EAS_BUILD_PLATFORM: "android", EAS_BUILD_PROFILE: "production-android-both" };

  it("stops without google-services.json", () => {
    expect(() => build(store)).toThrow("google-services.json");
  });

  it("takes the file it is given", () => {
    const file = "/tmp/google-services.json";
    expect(build({ ...store, GOOGLE_SERVICES_JSON: file })?.android.googleServicesFile).toBe(file);
  });

  it("asks nothing of iOS or of a preview", () => {
    expect(() => build({ ...store, EAS_BUILD_PLATFORM: "ios" })).not.toThrow();
    expect(() => build({ ...store, EAS_BUILD_PROFILE: "preview" })).not.toThrow();
  });
});
