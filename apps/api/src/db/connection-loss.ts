/** Socket errors, and Postgres still starting (57P03) or shutting down (57P01, 57P02). */
const CONNECTION_LOSS_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "57P01",
  "57P02",
  "57P03",
]);

/** pg gives this error no code when the socket closes during the handshake. */
const CLOSED_DURING_HANDSHAKE = "Connection terminated unexpectedly";

export function isConnectionLoss(err: unknown): err is Error {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: unknown }).code;
  return (
    (typeof code === "string" && CONNECTION_LOSS_CODES.has(code)) ||
    err.message === CLOSED_DURING_HANDSHAKE
  );
}
