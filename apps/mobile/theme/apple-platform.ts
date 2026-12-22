import { DeviceType, deviceType } from "expo-device";
import { Platform } from "react-native";

export function isIPadAppOnMac(): boolean {
  return Platform.OS === "ios" && deviceType === DeviceType.DESKTOP;
}
