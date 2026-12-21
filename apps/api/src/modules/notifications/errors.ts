/** Never reaches an HTTP response: the dispatcher parks the row instead of retrying. */
export class PermanentDispatchError extends Error {}

/** H51/H52: the row no longer matches what it describes (e.g. a delayed queue call). */
export class SupersededDispatchError extends Error {}
