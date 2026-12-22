import { describe, expect, it } from "vitest";
import { createArtRotation } from "./art-rotation.js";

function setup() {
  const store = new Map<string, string>();
  let time = 0;
  const create = () =>
    createArtRotation(
      (key) => store.get(key) ?? null,
      (key, value) => store.set(key, value),
      () => time,
    );
  return {
    create,
    later: () => {
      time += 10_000;
    },
  };
}

describe("art rotation (H55)", () => {
  it("shows the next variant on each appearance, across reloads", () => {
    const { create, later } = setup();
    const seen = [create, create, create, create].map((load) => {
      later();
      return load().acquire("lost", 3);
    });
    expect(seen).toEqual([0, 1, 2, 0]);
  });

  it("keeps the same one while mounted or when it comes straight back", () => {
    const { create, later } = setup();
    const rotation = create();
    expect(rotation.acquire("search", 3)).toBe(0);
    expect(rotation.acquire("search", 3)).toBe(0);
    rotation.release("search");
    rotation.release("search");
    expect(rotation.acquire("search", 3)).toBe(0);
    rotation.release("search");
    later();
    expect(rotation.acquire("search", 3)).toBe(1);
  });

  it("still takes turns when storage throws", () => {
    let time = 0;
    const blocked = () => {
      throw new Error("blocked");
    };
    const rotation = createArtRotation(blocked, blocked, () => time);
    expect(rotation.acquire("lost", 3)).toBe(0);
    rotation.release("lost");
    time += 10_000;
    expect(rotation.acquire("lost", 3)).toBe(1);
  });
});
