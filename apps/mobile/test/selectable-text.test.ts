import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const TEXT = /<(?:Animated\.)?Text\b((?:[^<>]|=>|<(?=\s|=))*?)>/g;

/** Selectable only while nothing is cut, so Android's missing ellipsis never shows. */
const WHOLE_WHILE_SELECTABLE = "selectable={!preview}";

it("cuts no selectable text on Android, which draws it no ellipsis (#1997)", () => {
  const cut: string[] = [];
  for (const root of ["app", "components"]) {
    const directory = join(__dirname, "..", root);
    for (const file of readdirSync(directory, { recursive: true, encoding: "utf8" })) {
      if (!file.endsWith(".tsx")) continue;
      for (const [text] of readFileSync(join(directory, file), "utf8").matchAll(TEXT)) {
        if (!/\bselectable\b/.test(text) || !text.includes("numberOfLines")) continue;
        if (text.includes("SELECTABLE_WHEN_CUT") || text.includes(WHOLE_WHILE_SELECTABLE)) continue;
        cut.push(`${root}/${file}: ${text}`);
      }
    }
  }
  expect(cut).toEqual([]);
});
