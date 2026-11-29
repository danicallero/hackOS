import { describe, expect, it } from "vitest";
import { parseCoordinate, parseCoordinatePair } from "./coords";

// H45/H47: venue coordinates pasted from Google Maps / Wikipedia.
describe("parseCoordinate", () => {
  it.each([
    ["43.3328", "lat", 43.3328],
    ["-8,410542", "lon", -8.410542],
    ["43°19′58″N", "lat", 43.332778],
    ["8°24′38″O", "lon", -8.410556],
    ["8°24'38\"W", "lon", -8.410556],
    ["33°51′S", "lat", -33.85],
    ["43°19,5′N", "lat", 43.325],
  ] as const)("reads %s as %s %f", (input, axis, expected) => {
    expect(parseCoordinate(input, axis)).toBe(expected);
  });

  it.each([
    ["", "lat"],
    ["abc", "lat"],
    ["91", "lat"],
    ["181", "lon"],
    ["43°19′58″E", "lat"], // east on a latitude
    ["43°19′58″N", "lon"], // north on a longitude
    ["43°61′N", "lat"], // minutes out of range
    ["43°19′60″N", "lat"], // seconds out of range
    ["91°N", "lat"],
  ] as const)("rejects %j on %s", (input, axis) => {
    expect(parseCoordinate(input, axis)).toBeNull();
  });
});

describe("parseCoordinatePair", () => {
  it.each([
    ["43.333168, -8.410542", { lat: 43.333168, lon: -8.410542 }],
    ["43.333168,-8.410542", { lat: 43.333168, lon: -8.410542 }],
    ["43,33; -8,41", { lat: 43.33, lon: -8.41 }],
    ["43.33 -8.41", { lat: 43.33, lon: -8.41 }],
    ["43°19′58″N 8°24′38″O", { lat: 43.332778, lon: -8.410556 }],
    ["8°24′38″O 43°19′58″N", { lat: 43.332778, lon: -8.410556 }],
  ])("splits %j", (input, expected) => {
    expect(parseCoordinatePair(input)).toEqual(expected);
  });

  it.each([
    "43,33", // a Spanish decimal, not a pair
    "43.33",
    "91.5, 10.2", // latitude out of range
    "43°19′N 44°10′N", // two latitudes
    "43°19′58″N",
    "hello",
  ])("does not treat %j as a pair", (input) => {
    expect(parseCoordinatePair(input)).toBeNull();
  });
});
