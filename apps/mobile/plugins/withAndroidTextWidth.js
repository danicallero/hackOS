const { withAndroidStyles } = require("expo/config-plugins");

// H55, #1948: from Android 15 a TextView breaks its lines by the ink of the letters, which can
// reach past their advance (the hook of a "j", the top of an "f"). React Native measures by the
// advance, so a text as wide as its content wrapped and lost its last word: "jue, 24 dic" was
// drawn as "jue, 24". React Native ships compiled, so the theme is where both can be made to agree.
const STYLE = "AppTextView";

function breakLinesByAdvance(resources) {
  const styles = (resources.style ?? []).filter((style) => style.$.name !== STYLE);
  const appTheme = styles.find((style) => style.$.name === "AppTheme");
  if (!appTheme) throw new Error("withAndroidTextWidth: styles.xml has no AppTheme");
  appTheme.item = (appTheme.item ?? []).filter((item) => item.$.name !== "android:textViewStyle");
  appTheme.item.push({ $: { name: "android:textViewStyle" }, _: `@style/${STYLE}` });
  styles.push({
    $: { name: STYLE, parent: "Widget.AppCompat.TextView" },
    item: [{ $: { name: "android:useBoundsForWidth", "tools:targetApi": "35" }, _: "false" }],
  });
  resources.$ = { ...resources.$, "xmlns:tools": "http://schemas.android.com/tools" };
  resources.style = styles;
  return resources;
}

function withAndroidTextWidth(config) {
  return withAndroidStyles(config, (config) => {
    config.modResults.resources = breakLinesByAdvance(config.modResults.resources);
    return config;
  });
}

module.exports = withAndroidTextWidth;
module.exports.breakLinesByAdvance = breakLinesByAdvance;
