"use client";

import { useEffect } from "react";
import { installInAppHistory } from "@/lib/in-app-history";

/** Mount once, in the app layout, for `BackLink`. */
export function InAppHistoryTracker() {
  useEffect(() => installInAppHistory(), []);
  return null;
}
