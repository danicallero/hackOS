import { ERROR_REASONS, type ErrorReason } from "@hackos/shared/error-reasons";
import { ApiError } from "@/lib/api";

/** What the API would answer, known before sending the file. */
export function uploadRefusal(
  file: File,
  {
    types,
    unsupported,
    maxMb,
  }: { types: readonly string[]; unsupported: ErrorReason; maxMb: number },
): ApiError | null {
  if (!types.includes(file.type)) {
    return new ApiError(400, "bad_request", "Unsupported file", { code: unsupported });
  }
  if (file.size <= maxMb * 1024 * 1024) return null;
  return new ApiError(413, "payload_too_large", "File too large", {
    code: ERROR_REASONS.FILE_TOO_LARGE,
    maxMb,
  });
}
