import { AppState } from "react-native";

/**
 * For work nothing on screen can retry: a failure runs again the next time the app comes to the
 * foreground. Returns the unsubscribe.
 */
export function retryOnForeground(task: () => Promise<unknown>, failure: string): () => void {
  let failed = false;
  const run = () => {
    failed = false;
    task().catch((error) => {
      failed = true;
      console.warn(failure, error);
    });
  };
  run();
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active" && failed) run();
  });
  return () => subscription.remove();
}
