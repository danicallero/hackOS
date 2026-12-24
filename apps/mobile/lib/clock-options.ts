import { deviceTimeZone, formatInZone, zonedParts } from "@hackos/shared/event-time";
import { requireOptionalNativeModule } from "expo";
import { Platform, Settings } from "react-native";

type LocalizationModule = { getCalendars: () => { uses24hourClock?: boolean | null }[] };

// Optional: a binary built before expo-localization was added must keep opening.
const localization = requireOptionalNativeModule<LocalizationModule>("ExpoLocalization");

/**
 * H55. Without the native module, iOS still stores the "24-Hour Time" switch as a forced override
 * of the region.
 */
export function deviceUses24Hour(): boolean | undefined {
  const system = localization?.getCalendars()[0]?.uses24hourClock;
  if (typeof system === "boolean") return system;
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

/**
 * H55. The app's language with the phone's region, for native pickers, which otherwise follow the
 * phone. An explicit locale loses the 12/24-hour setting, so it travels along.
 */
export function pickerLocale(language: string): string | undefined {
  if (Platform.OS !== "ios") return undefined;
  const stored: unknown = Settings.get("AppleLocale");
  const [identifier = "", keywords = ""] = (typeof stored === "string" ? stored : "").split("@");
  const region = identifier.split(/[_-]/).find((part) => /^(?:[A-Z]{2}|\d{3})$/.test(part));
  const uses24 = deviceUses24Hour();
  const extras = [
    ...keywords.split(";").filter((keyword) => keyword && !keyword.startsWith("hours=")),
    ...(uses24 === undefined ? [] : [`hours=${uses24 ? "h23" : "h12"}`]),
  ];
  const locale = region ? `${language}_${region}` : language;
  return extras.length > 0 ? `${locale}@${extras.join(";")}` : locale;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function clockLabel(hour: number, minute: number, uses24: boolean, second?: number) {
  const tail = `${pad(minute)}${second === undefined ? "" : `:${pad(second)}`}`;
  if (uses24) return `${pad(hour)}:${tail}`;
  return `${hour % 12 || 12}:${tail} ${hour < 12 ? "AM" : "PM"}`;
}

/** Hermes does not reliably honor `hourCycle`, so Intl only formats the date around the clock. */
export function formatClock(
  value: string | number | Date,
  timeZone: string,
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions,
): string {
  const uses24 = deviceUses24Hour();
  const date = new Date(value);
  const showsTime = Boolean(options.hour || options.timeStyle) && !options.hourCycle;
  if (!showsTime || uses24 === undefined || Number.isNaN(date.getTime())) {
    return formatInZone(value, timeZone, locale, options);
  }
  const { hour: _hour, minute: _minute, second, timeStyle, ...dateOptions } = options;
  const parts = zonedParts(date.getTime(), timeZone);
  const time = clockLabel(
    parts.hour,
    parts.minute,
    uses24,
    second || timeStyle === "medium" ? parts.second : undefined,
  );
  if (Object.keys(dateOptions).length === 0) return time;
  return `${formatInZone(value, timeZone, locale, dateOptions)}, ${time}`;
}

const DEVICE_DATE_TIME: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
};

export function formatDeviceClock(
  value: string | number | Date,
  locale: string | undefined,
  options = DEVICE_DATE_TIME,
): string {
  return formatClock(value, deviceTimeZone(), locale, options);
}
