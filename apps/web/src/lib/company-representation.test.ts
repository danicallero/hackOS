import { describe, expect, it } from "vitest";
import { personCompanies } from "./directory";
import { speakerCompanies } from "./logistics";

describe("company representation (H44, H48)", () => {
  const enterprises = [
    { id: 1, name: "Acme", logoUrl: null },
    { id: 2, name: "Globex", logoUrl: null },
  ];

  it("lists every company a person or speaker represents", () => {
    expect(personCompanies({ enterprises })).toEqual(enterprises);
    expect(speakerCompanies({ userId: 7, name: "Ada", avatarUrl: null, enterprises })).toEqual(
      enterprises,
    );
  });

  it("lists none for someone who represents no company", () => {
    expect(personCompanies({ enterprises: [] })).toEqual([]);
    expect(speakerCompanies({ userId: 7, name: "Ada", avatarUrl: null })).toEqual([]);
  });
});
