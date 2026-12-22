import { expect, it } from "vitest";
import { withoutTrailingSlashes } from "./url.js";

it.each([
  ["https://event.example", "https://event.example"],
  ["https://event.example///", "https://event.example"],
  ["https://event.example/a/b/", "https://event.example/a/b"],
  ["/", ""],
  ["", ""],
])("drops only the slashes that end %j", (url, expected) => {
  expect(withoutTrailingSlashes(url)).toBe(expected);
});
