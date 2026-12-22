import type { Href } from "expo-router";
import { shouldUseOverflowMenu } from "@/lib/tabs";

/**
 * #935. In memory only: a link opened while signed out is one-off, and a killed app simply drops
 * it.
 */
let pendingCode: string | null = null;

export function setPendingCompanyTag(code: string): void {
  pendingCode = code;
}

export function takePendingCompanyTag(): string | null {
  const code = pendingCode;
  pendingCode = null;
  return code;
}

export function collectCompanyTagHref(code: string, capabilities: string[]): Href {
  return {
    pathname: shouldUseOverflowMenu(capabilities) ? "/(tabs)/others/diary" : "/(tabs)/diary",
    params: { view: "companies", collect: code },
  } as Href;
}
