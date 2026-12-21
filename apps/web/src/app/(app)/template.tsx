import { ViewTransition } from "react";

/**
 * Templates remount on every segment change, so this animates per navigation while the shell
 * stays still. Timing and reduced motion are in globals.css (`.route-enter`, `.route-exit`).
 */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="route-enter" exit="route-exit" default="none">
      {children}
    </ViewTransition>
  );
}
