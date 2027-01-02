import { expect, it } from "vitest";
import { proposedCatalogName } from "../src/lib/catalog-name.js";

it.each([
  ["datos", "Datos"],
  ["  ética   de datos ", "Ética de datos"],
  ["node.js", "Node.js"],
  ["IA", "IA"],
  ["iOS", "iOS"],
  ["iPhone y iPad", "iPhone y iPad"],
  ["3d", "3d"],
])("shows %j as %j (H12, H61)", (typed, shown) => {
  expect(proposedCatalogName(typed)).toBe(shown);
});
