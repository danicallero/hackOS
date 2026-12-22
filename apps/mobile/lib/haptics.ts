import * as Haptics from "expo-haptics";

export type HapticIntent =
  | "selection"
  | "light"
  | "medium"
  | "rigid"
  | "soft"
  | "success"
  | "warning"
  | "error";

/**
 * H22-H26/H51: a device without a haptic engine must never fail the interaction. The OS drops the
 * call when touch feedback is off (#1170); nothing here overrides that.
 */
export async function haptic(intent: HapticIntent): Promise<void> {
  if (process.env.EXPO_OS === "web") return;

  try {
    switch (intent) {
      case "selection":
        await Haptics.selectionAsync();
        return;
      case "light":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        return;
      case "medium":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        return;
      case "rigid":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid);
        return;
      case "soft":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
        return;
      case "success":
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        return;
      case "warning":
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        return;
      case "error":
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return;
    }
  } catch {
    // H22-H26/H51: haptics are supplemental; visual and accessibility cues remain primary.
  }
}
