import { NativeModule, requireOptionalNativeModule } from "expo";

/**
 * Android Live Updates (#966). Hybrid, because promotion forbids custom views:
 * a promoted Live Update on Android 16+, otherwise an ongoing notification with
 * a custom `card`. iOS uses `expo-widgets`, so this resolves to `null` there.
 */

export type LiveUpdateGlyph =
  | "people"
  | "door"
  | "queue"
  | "meal"
  | "mic"
  | "games"
  | "workshop"
  | "star"
  | "calendar"
  | "flag"
  | "sparkles"
  | "submit"
  | "check"
  | "badge";

export type LiveUpdateTone = "accent" | "go" | "neutral" | "warning" | "alert";

/** One plain bar, `value` out of 100. */
export interface LiveUpdateProgress {
  value: number;
  tone: LiveUpdateTone;
}

/**
 * Non-promoted path only. A `{time}` in a line is the running timer: `headline` and `detail` count
 * down to `countdownTo`, `headerTrailing` counts up from `countUpFrom`.
 */
export interface LiveUpdateCard {
  header: string;
  headerTrailing?: string | null;
  headline: string;
  headlineTone?: LiveUpdateTone | null;
  /** Beside a headline that is a figure: "of 180 people". */
  unit?: string | null;
  detail?: string | null;
  detailTone?: LiveUpdateTone | null;
  /** The line that stays next to the headline when the card is collapsed. */
  collapsed?: "header" | "detail";
}

export interface LiveUpdateSpec {
  id: string;
  /** Also the accessible summary of the card. */
  title: string;
  text?: string | null;
  subText?: string | null;
  /** Substring of `title`. */
  emphasis?: string | null;
  /** Fully shown only up to 7 characters. */
  shortCriticalText?: string | null;
  /** Epoch ms. */
  countdownTo?: number | null;
  /** Epoch ms. */
  countUpFrom?: number | null;
  progress?: LiveUpdateProgress | null;
  card?: LiveUpdateCard | null;
  /** Recorded with a dismissal. */
  phase?: string | null;
  url: string;
  action?: { label: string; url: string } | null;
  tone: LiveUpdateTone;
  icon: LiveUpdateGlyph;
  /** Heads-up and sound; silent otherwise. */
  alert?: boolean;
  /** 0 is the most important. */
  rank?: number | null;
}

declare class LiveUpdatesModule extends NativeModule<Record<string, never>> {
  /** False below API 26, which has no notification channels. */
  isSupported(): boolean;
  /** False below Android 16. */
  canPostPromotedNotifications(): boolean;
  openPromotionSettings(): void;
  show(spec: LiveUpdateSpec): void;
  dismiss(id: string): void;
  activeIds(): string[];
  /**
   * Id to phase for notifications the person swiped away, returned once. App
   * cancels, force-stop and reboot never appear.
   */
  consumeDismissals(): Record<string, string>;
}

export default requireOptionalNativeModule<LiveUpdatesModule>("LiveUpdates");
