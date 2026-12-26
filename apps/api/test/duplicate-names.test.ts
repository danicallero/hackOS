import { describe, expect, it } from "vitest";
import { findDuplicateNames } from "../src/lib/duplicate-names.js";

/** H12, H16, H61 */

const groupsOf = (names: string[], different: [string, string][] = []) => {
  const id = (name: string) => names.indexOf(name) + 1;
  return findDuplicateNames(
    names.map((name) => ({ id: id(name), name })),
    different.map(([a, b]) => [id(a), id(b)] as const),
  ).map((group) => group.map((value) => names[value - 1]));
};

describe("names that look like the same value", () => {
  it.each([
    ["accents and case", ["Universidade da Coruña", "universidade da coruna"]],
    ["the joining words", ["Universidade de A Coruña", "Universidad da Coruña"]],
    ["an abbreviation with a dot", ["Univ. da Coruña", "Universidade da Coruña"]],
    ["an abbreviation without it", ["Ing Informática", "Ingeniería Informática"]],
    ["a typo", ["Universidade da Cruña", "Universidade da Coruña"]],
    ["two letters swapped", ["Ingeniería Infromática", "Ingeniería Informática"]],
    ["a plural", ["Telecomunicación", "Telecomunicaciones"]],
    ["the order of the words", ["Coruña, Universidade da", "Universidade da Coruña"]],
    ["the label of a degree", ["Grado en Física", "Física"]],
    ["spaces and dots inside a name", ["Node.js", "NodeJS", "Node JS"]],
    ["initials with the joining words", ["UDC", "Universidade da Coruña"]],
    ["initials without them", ["USC", "Universidade de Santiago de Compostela"]],
    ["initials with dots", ["U.D.C.", "Universidade da Coruña"]],
    ["initials beside the name", ["Universidade da Coruña (UDC)", "Universidade da Coruña"]],
    ["two capital letters", ["ML", "Machine Learning"]],
  ])("groups them by %s", (_, names) => {
    expect(groupsOf(names)).toEqual([names]);
  });

  it.each([
    ["short names one letter apart", ["MySQL", "MSSQL"]],
    ["a word that starts another", ["Java", "JavaScript"]],
    ["another first letter", ["Universidad de Valencia", "Universidad de Palencia"]],
    ["two letters apart", ["Filología", "Filosofía"]],
    ["another number", ["Matemáticas 1", "Matemáticas 2"]],
    ["one word more", ["React", "React Native"]],
    ["symbols that are the name", ["C", "C++", "C#"]],
    ["two lowercase letters", ["go", "Game Operations"]],
    ["names without letters", ["🎨", "🎧"]],
  ])("does not group %s", (_, names) => {
    expect(groupsOf(names)).toEqual([]);
  });

  it("gathers every spelling and the initials in one group, in the order of the list", () => {
    expect(
      groupsOf(["UDC", "Universidade da Coruña", "Univ. da Coruña", "Universidade de Vigo"]),
    ).toEqual([["UDC", "Universidade da Coruña", "Univ. da Coruña"]]);
  });

  it("suggests initials once with each name they can stand for", () => {
    const names = ["UPV", "Universidad Politécnica de Valencia", "Universidad del País Vasco"];
    expect(groupsOf(names)).toEqual([
      ["UPV", "Universidad Politécnica de Valencia"],
      ["UPV", "Universidad del País Vasco"],
    ]);
    expect(groupsOf(names, [["UPV", "Universidad del País Vasco"]])).toEqual([
      ["UPV", "Universidad Politécnica de Valencia"],
    ]);
  });
});

describe("values someone said are different", () => {
  const [a, b, c] = ["Informática", "Informático", "Informatica."];

  it("are not suggested again, also through a third value", () => {
    expect(groupsOf([a, b], [[a, b]])).toEqual([]);
    expect(groupsOf([a, b, c], [[a, b]])).toEqual([[a, c]]);
  });

  it("do not stop a new value from being suggested with one of them", () => {
    expect(
      groupsOf(
        [a, b, c],
        [
          [a, b],
          [a, c],
        ],
      ),
    ).toEqual([[b, c]]);
  });
});

it("reads a catalog of thousands of names at once", () => {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const word = (n: number) =>
    Array.from({ length: 8 }, (_, i) => letters[(n * 7 ** i + i * n) % 26]).join("");
  const values = Array.from({ length: 5_000 }, (_, i) => ({ id: i + 1, name: word(i * i + 3) }));
  const started = performance.now();
  findDuplicateNames(values);
  expect(performance.now() - started).toBeLessThan(2_000);
});
