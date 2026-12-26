const { breakLinesByAdvance } = require("../plugins/withAndroidTextWidth.js");
const { plugins } = require("../app.config.ts").default({ config: { android: {}, ios: {} } });

type Style = { $: { name: string }; item: { $: { name: string }; _: string }[] };

const value = (style: Style | undefined, name: string) =>
  style?.item.find((item) => item.$.name === name)?._;

describe("Android text is drawn at the width it was measured (H55, #1948)", () => {
  const theme = () => ({ style: [{ $: { name: "AppTheme" }, item: [] }] as Style[] });

  it("breaks lines by the advance, as React Native measures", () => {
    const { style } = breakLinesByAdvance(theme()) as { style: Style[] };
    const app = style.find((entry) => entry.$.name === "AppTheme");
    const text = style.find(
      (entry) => `@style/${entry.$.name}` === value(app, "android:textViewStyle"),
    );
    expect(value(text, "android:useBoundsForWidth")).toBe("false");
  });

  it("writes the same styles when it runs again", () => {
    const once = breakLinesByAdvance(theme());
    expect(breakLinesByAdvance(structuredClone(once))).toEqual(once);
  });

  it("is part of the build", () => {
    expect(plugins).toContain("./plugins/withAndroidTextWidth.js");
  });
});
