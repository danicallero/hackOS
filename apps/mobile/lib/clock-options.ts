import { Platform, Settings } from "react-native";

/**
 * H55: whether the phone shows a 24-hour clock, or undefined when it cannot be read (Android),
 * leaving the app language's own convention. iOS keeps the "24-Hour Time" switch as a forced
 * override of what the region would show.
 */
export function deviceUses24Hour(): boolean | undefined {
  if (Platform.OS !== "ios") return undefined;
  if (Settings.get("AppleICUForce24HourTime")) return true;
  if (Settings.get("AppleICUForce12HourTime")) return false;
  const region: unknown = Settings.get("AppleLocale");
  if (typeof region !== "string") return undefined;
  const sample = new Intl.DateTimeFormat(region.split("@")[0]?.replace(/_/g, "-"), {
    hour: "numeric",
    timeZone: "UTC",
  }).format(Date.UTC(2000, 0, 1, 13));
  return sample.includes("13");
}

/** `options` with the phone's 12/24-hour choice, when they show an hour and do not fix one. */
export function clockOptions(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormatOptions {
  if (!(options.hour || options.timeStyle) || options.hourCycle || options.hour12 !== undefined) {
    return options;
  }
  const uses24 = deviceUses24Hour();
  return uses24 === undefined ? options : { ...options, hourCycle: uses24 ? "h23" : "h12" };
}
