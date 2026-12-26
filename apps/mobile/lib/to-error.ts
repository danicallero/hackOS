/** What a `catch` caught, as an Error. The screens word it with `apiErrorCopy`, never with this text. */
export function toError(cause: unknown, message = String(cause)): Error {
  return cause instanceof Error ? cause : new Error(message);
}
