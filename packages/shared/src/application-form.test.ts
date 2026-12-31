import { LOGISTICS_SECTION_KEY } from "@hackos/shared/applications";
import { describe, expect, it } from "vitest";
import { storedSections, withLogisticsSection } from "./application-form.js";

const section = (key: string) => ({ key, title: { en: key, es: key, gl: key } });
const keys = (sections: { key: string }[]) => sections.map(({ key }) => key);

describe("where Logistics goes (H11, H12)", () => {
  it("comes last when the form does not place it", () => {
    expect(keys(withLogisticsSection([section("about"), section("legal")], true))).toEqual([
      "about",
      "legal",
      LOGISTICS_SECTION_KEY,
    ]);
  });

  it("keeps the place the form gave it, with its own title", () => {
    const placed = withLogisticsSection(
      [section("about"), section(LOGISTICS_SECTION_KEY), section("legal")],
      true,
    );
    expect(keys(placed)).toEqual(["about", LOGISTICS_SECTION_KEY, "legal"]);
    expect(placed[1].title.en).toBe("Logistics");
  });

  it("disappears when the form asks for neither shirt size nor diet", () => {
    expect(
      keys(withLogisticsSection([section(LOGISTICS_SECTION_KEY), section("legal")], false)),
    ).toEqual(["legal"]);
  });

  it("is stored only when something follows it", () => {
    expect(keys(storedSections([section("about"), section(LOGISTICS_SECTION_KEY)]))).toEqual([
      "about",
    ]);
    expect(keys(storedSections([section(LOGISTICS_SECTION_KEY), section("legal")]))).toEqual([
      LOGISTICS_SECTION_KEY,
      "legal",
    ]);
  });
});
