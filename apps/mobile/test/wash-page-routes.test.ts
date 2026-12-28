/// <reference types="node" />
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MOBILE = join(__dirname, "..");
const read = (file: string) => readFileSync(join(MOBILE, file), "utf8");
const washScreens = globSync("components/**/*.tsx", { cwd: MOBILE })
  .filter((file) => read(file).includes("<WashPage"))
  .map((file) => `@/${file.replace(/\.tsx$/, "")}`);
const washRoutes = globSync("app/**/*.tsx", { cwd: MOBILE })
  .filter((file) => washScreens.some((screen) => read(file).includes(`"${screen}"`)))
  .map((file) => file.replace(/^app\//, "").replace(/\.tsx$/, ""));
const layout = read("app/_layout.tsx");

/** #2018: on a folded Duo the rows of a wash page ran under the clock and Back. */
describe("the route of a wash page pads it clear of the side column (H55)", () => {
  it("finds the pages", () => {
    expect(washRoutes).toContain("others/reminders/[kind]");
    expect(washRoutes.length).toBeGreaterThan(5);
  });

  it.each(washRoutes)("%s uses the shared options", (route) => {
    const screen = layout.split(`name="${route}"`)[1]?.split("/>")[0];
    expect(screen).toMatch(/options=\{(washPageOptions|searchedWashPageOptions)\}/);
  });

  it.each([
    "washPageOptions",
    "searchedWashPageOptions",
  ])("%s keeps the stack's padding", (name) => {
    const options = layout.split(`const ${name} = {`)[1]?.split("};")[0];
    expect(options).toBeTruthy();
    expect(options).not.toContain("contentStyle");
  });
});
