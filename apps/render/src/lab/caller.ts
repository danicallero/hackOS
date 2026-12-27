import type { IncomingMessage } from "node:http";
import { HttpError } from "../http.js";

/**
 * Listening on 127.0.0.1 is not enough: any page open in the same browser can send requests
 * there, and a domain that resolves to 127.0.0.1 would even read the answers. Only the
 * lab's own address passes.
 */
export function checkCaller({ headers, socket }: IncomingMessage): void {
  const own = ["127.0.0.1", "localhost"].map((name) => `${name}:${socket.localPort}`);
  if (!headers.host || !own.includes(headers.host)) throw new HttpError(403, "Unknown host");
  if (headers.origin !== undefined && headers.origin !== `http://${headers.host}`) {
    throw new HttpError(403, "Unknown origin");
  }
}
