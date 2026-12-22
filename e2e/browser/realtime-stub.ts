import type { Page } from "@playwright/test";

type RealtimeWindow = Window & { __emitRealtime?: (envelope: unknown) => number };

interface Envelope {
  topic: string;
  type: string;
  id: string;
  at: string;
  data: Record<string, unknown>;
}

/** The client reads realtime over a fetch stream, not EventSource. */
export async function stubRealtimeStream(page: Page) {
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    const controllers = new Set<ReadableStreamDefaultController<Uint8Array>>();
    (window as RealtimeWindow).__emitRealtime = (envelope) => {
      const frame = `data: ${JSON.stringify(envelope)}\n\n`;
      for (const controller of controllers) controller.enqueue(new TextEncoder().encode(frame));
      return controllers.size;
    };
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.includes("/api/realtime/stream")) return originalFetch(input, init);
      let controller: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({
        start(value) {
          controller = value;
          controllers.add(value);
        },
        cancel() {
          controllers.delete(controller);
        },
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    };
  });
}

/** Resolves to the number of open streams that received the event. */
export function emitRealtime(page: Page, envelope: Envelope): Promise<number> {
  return page.evaluate(
    (event) => (window as RealtimeWindow).__emitRealtime?.(event) ?? 0,
    envelope,
  );
}
