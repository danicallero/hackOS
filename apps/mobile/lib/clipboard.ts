import { requireOptionalNativeModule } from "expo";

export function clipboardModule() {
  return requireOptionalNativeModule<{
    setStringAsync(value: string, options: object): Promise<boolean>;
  }>("ExpoClipboard");
}
