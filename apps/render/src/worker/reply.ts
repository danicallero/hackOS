import { createReadStream } from "node:fs";
import type { ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import type { CampaignRenderEvent, CampaignRenderResult } from "@hackos/shared/campaign-render";
import { RenderCanceledError, RenderTimeoutError } from "../render.js";

/** A caller that takes nothing of the file for this long is gone, whatever its socket says. */
const STALLED_MS = 30_000;

/**
 * The answer to an accepted render: a line of JSON per event and, after `rendered`, the
 * bytes of the file. It never ends the response; whoever holds the slot does, once free.
 */
export class RenderReply {
  readonly #response: ServerResponse;
  readonly #heartbeat: NodeJS.Timeout;
  #percent = 0;

  constructor(response: ServerResponse, heartbeatMs: number) {
    this.#response = response;
    response.writeHead(200, { "Content-Type": "application/octet-stream" });
    this.#send({ type: "progress", percent: 0 });
    this.#heartbeat = setInterval(
      () => this.#send({ type: "progress", percent: this.#percent }),
      heartbeatMs,
    );
  }

  progress(percent: number): void {
    const whole = Math.floor(percent);
    if (whole <= this.#percent) return;
    this.#percent = whole;
    this.#send({ type: "progress", percent: whole });
  }

  async file({ path, ...result }: CampaignRenderResult, signal: AbortSignal): Promise<void> {
    clearInterval(this.#heartbeat);
    this.#send({ type: "rendered", result });
    this.#response.setTimeout(STALLED_MS, () => this.#response.destroy());
    await pipeline(createReadStream(path), this.#response, { end: false, signal });
  }

  failed(error: unknown): void {
    clearInterval(this.#heartbeat);
    this.#send({
      type: "failed",
      code: failureCode(error),
      message: error instanceof Error ? error.message : String(error),
    });
  }

  #send(event: CampaignRenderEvent): void {
    this.#response.write(`${JSON.stringify(event)}\n`);
  }
}

/** Whoever canceled by leaving reads nothing, so a canceled render still heard is a shutdown. */
function failureCode(error: unknown): "stopping" | "timeout" | "failed" {
  if (error instanceof RenderCanceledError) return "stopping";
  return error instanceof RenderTimeoutError ? "timeout" : "failed";
}
