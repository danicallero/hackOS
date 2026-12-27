import type { FastifyReply } from "fastify";

/**
 * Aborts when whoever asked leaves before the answer. Fastify's `request.signal` listens to the
 * request, which closes as soon as its body is read, so it says nothing about a `POST`.
 */
export function callerSignal({ raw }: FastifyReply): AbortSignal {
  const controller = new AbortController();
  const leave = () => {
    if (!raw.writableFinished) controller.abort();
  };
  if (raw.closed) leave();
  else raw.once("close", leave);
  return controller.signal;
}
