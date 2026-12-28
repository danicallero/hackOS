import type { CampaignRenderEvent, CampaignRenderRefusal } from "@hackos/shared/campaign-render";

/** Reads a whole answer as docs/features/campaign-render.md tells the API to. */
export async function readAnswer(response: Response): Promise<{
  events: CampaignRenderEvent[];
  file: Buffer;
}> {
  let rest = Buffer.from(await response.arrayBuffer());
  const events: CampaignRenderEvent[] = [];
  while (events.at(-1)?.type !== "rendered" && rest.length > 0) {
    const end = rest.indexOf("\n");
    events.push(JSON.parse(rest.subarray(0, end).toString()) as CampaignRenderEvent);
    rest = rest.subarray(end + 1);
  }
  return { events, file: rest };
}

export async function readRefusal(response: Response) {
  return {
    status: response.status,
    retryAfter: response.headers.get("retry-after"),
    ...((await response.json()) as CampaignRenderRefusal),
  };
}

/** The first line of an answer still in course, so a test knows the render has started. */
export async function firstEvent(response: Response): Promise<CampaignRenderEvent> {
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  const { value } = await reader.read();
  reader.releaseLock();
  return JSON.parse(
    Buffer.from(value ?? [])
      .toString()
      .split("\n", 1)[0] as string,
  );
}
