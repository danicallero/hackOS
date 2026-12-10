import { showError } from "@/lib/error-toast";
import { isTransientError } from "@/lib/offline-error";

/** Reports a failed action; Retry is offered only when trying again can help (R038). */
export function showFailure(cause: unknown, message: string, retry?: () => void): void {
  showError({ message, onRetry: retry && isTransientError(cause) ? retry : undefined });
}
