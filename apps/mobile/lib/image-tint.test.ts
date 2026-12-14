jest.mock("./directory", () => ({ apiImageSource: (uri: string) => ({ uri }) }));

import { renderHook, waitFor } from "@testing-library/react-native";
import { clearImageTints, createTintCache, getCachedImageTint, useImageBleed } from "./image-tint";

it.each([
  ['<svg xmlns="http://www.w3.org/2000/svg"><path fill="#e30613"/></svg>', "#e30613"],
  ['<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>', null],
])("insets vector SVGs when their edges cannot be measured", async (svg, color) => {
  clearImageTints();
  const bytes = Uint8Array.from(svg, (char) => char.charCodeAt(0));
  const fetchSpy = jest.spyOn(global, "fetch").mockResolvedValue({
    ok: true,
    arrayBuffer: async () => bytes.buffer,
  } as Response);
  try {
    const uri = `https://logo.test/${color ?? "plain"}.svg`;
    const { result, unmount } = await renderHook(() => useImageBleed(uri));
    expect(result.current).toBe(true);
    await waitFor(() => expect(getCachedImageTint(uri)).toBe(color));
    expect(result.current).toBe(true);
    await unmount();
  } finally {
    fetchSpy.mockRestore();
    clearImageTints();
  }
});

describe("tint cache", () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve));

  it("dedupes in-flight work and serves the cached color synchronously", async () => {
    const decode = jest.fn(async () => "#112233");
    const cache = createTintCache(decode, (run) => run());
    expect(cache.get("a")).toBeUndefined();
    const [first, second] = [cache.prefetch("a"), cache.prefetch("a")];
    expect(await first).toBe("#112233");
    expect(await second).toBe("#112233");
    expect(decode).toHaveBeenCalledTimes(1);
    expect(cache.get("a")).toBe("#112233");
    await cache.prefetch("a");
    expect(decode).toHaveBeenCalledTimes(1);
  });

  it("caches a failed decode as no color and never rejects", async () => {
    const cache = createTintCache(
      async () => Promise.reject(new Error("boom")),
      (run) => run(),
    );
    expect(await cache.prefetch("bad")).toBeNull();
    expect(cache.get("bad")).toBeNull();
  });

  it("runs at most two decodes at once", async () => {
    let active = 0;
    let peak = 0;
    const releases: (() => void)[] = [];
    const decode = () =>
      new Promise<string | null>((resolve) => {
        active += 1;
        peak = Math.max(peak, active);
        releases.push(() => {
          active -= 1;
          resolve("#010203");
        });
      });
    const cache = createTintCache(decode, (run) => run());
    const all = ["a", "b", "c", "d"].map((uri) => cache.prefetch(uri));
    expect(releases).toHaveLength(2);
    while (releases.length > 0) {
      (releases.shift() as () => void)();
      await flush();
    }
    await Promise.all(all);
    expect(peak).toBe(2);
    expect(cache.get("d")).toBe("#010203");
  });

  it("notifies subscribers once the color is ready", async () => {
    const cache = createTintCache(
      async () => "#abcdef",
      (run) => run(),
    );
    const listener = jest.fn();
    cache.subscribe("a", listener);
    await cache.prefetch("a");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("ignores empty urls", () => {
    const cache = createTintCache(jest.fn(), (run) => run());
    expect(cache.prefetch(null)).toBeNull();
    expect(cache.get(undefined)).toBeNull();
  });
});
