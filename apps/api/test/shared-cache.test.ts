import { randomUUID } from "node:crypto";
import { EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { afterAll, describe, expect, it } from "vitest";
import { invalidateSharedCache, sharedCache } from "../src/lib/shared-cache.js";
import { broadcast } from "../src/lib/sse.js";
import { closeValkey } from "../src/lib/valkey.js";

afterAll(closeValkey);

describe("sharedCache (H18, H47, H45)", () => {
  it("computes once for concurrent callers and serves later ones from the cache", async () => {
    const namespace = `test-${randomUUID()}`;
    let signalStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    let finishCompute!: () => void;
    const finish = new Promise<void>((resolve) => {
      finishCompute = resolve;
    });
    let computed = 0;
    const compute = async () => {
      computed++;
      signalStarted();
      await finish;
      return { value: computed };
    };
    const pending = Promise.all(
      Array.from({ length: 20 }, () => sharedCache(namespace, "k", 30, compute)),
    );
    await started;
    finishCompute();
    const results = await pending;
    expect(computed).toBe(1);
    expect(new Set(results.map((result) => result.value))).toEqual(new Set([1]));
    expect(await sharedCache(namespace, "k", 30, compute)).toEqual({ value: 1 });
    expect(computed).toBe(1);
  });

  it("recomputes after the namespace is invalidated", async () => {
    const namespace = `test-${randomUUID()}`;
    let computed = 0;
    const compute = async () => ({ value: ++computed });
    await sharedCache(namespace, "k", 30, compute);
    await invalidateSharedCache(namespace);
    expect(await sharedCache(namespace, "k", 30, compute)).toEqual({ value: 2 });
  });

  it.each([
    [SSE_TOPICS.CONTENT, "content"],
    [SSE_TOPICS.SPONSORS, "public-content"],
    [SSE_TOPICS.PUBLIC_CONTENT, "public-content"],
    [SSE_TOPICS.QUEUE, "tv"],
    [SSE_TOPICS.PROJECTS, "gallery"],
  ])("a %s broadcast invalidates the %s cache", async (topic, namespace) => {
    const key = `broadcast-${randomUUID()}`;
    let source = { value: 1 };
    const read = () => sharedCache(namespace, key, 30, async () => source);
    expect(await read()).toEqual({ value: 1 });
    source = { value: 2 };
    expect(await read()).toEqual({ value: 1 });
    await broadcast(
      topic,
      topic === SSE_TOPICS.PUBLIC_CONTENT ? EVENTS.DATA_CHANGED : EVENTS.DOMAIN_CHANGED,
      {},
    );
    expect(await read()).toEqual({ value: 2 });
  });
});
