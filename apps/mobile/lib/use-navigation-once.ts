import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";
import { haptic } from "@/lib/haptics";

/** H55: accept one destination per visit, including taps before the stack transition starts. */
export function useNavigationOnce() {
  const opening = useRef(false);
  useFocusEffect(
    useCallback(() => {
      opening.current = false;
    }, []),
  );
  return useCallback(() => {
    if (opening.current) return false;
    opening.current = true;
    void haptic("selection");
    return true;
  }, []);
}
