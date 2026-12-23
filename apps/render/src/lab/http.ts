import type { IncomingMessage, ServerResponse } from "node:http";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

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

export async function readBody(request: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  // Read to the end, without keeping it, even when it is too much: a browser only reads the
  // answer once it has sent everything.
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= maxBytes) chunks.push(chunk);
  }
  if (size > maxBytes) {
    throw new HttpError(413, `The lab takes up to ${maxBytes / 1024 / 1024} MB`);
  }
  return Buffer.concat(chunks);
}

export function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

export function pathOf(request: IncomingMessage): string {
  try {
    return decodeURIComponent((request.url ?? "/").split("?", 1)[0] ?? "/");
  } catch {
    throw new HttpError(400, "Malformed address");
  }
}
