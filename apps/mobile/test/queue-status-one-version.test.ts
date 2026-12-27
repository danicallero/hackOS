/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const mobile = join(__dirname, "..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !name.includes(".test.") ? [path] : [];
  });
}

const sources = ["app", "components", "lib"]
  .flatMap((dir) => files(join(mobile, dir)))
  .map((path) => ({ name: relative(mobile, path), text: readFileSync(path, "utf8") }));

const naming = (pattern: RegExp) =>
  sources.filter(({ text }) => pattern.test(text)).map(({ name }) => name);

/** A rounded tinted box holding text: the shape of `StatusPill`, drawn by hand. */
function handDrawnPills(text: string): number {
  const opening = /<View\b[^<]*?style=\{\{[^<]*?\}\}[^<]*?>/g;
  return [...text.matchAll(opening)].filter((match) => {
    const [tag] = match;
    const after = text.slice(match.index + tag.length);
    const children = after.slice(0, after.indexOf("</View>"));
    return (
      /borderRadius: radius\.full/.test(tag) &&
      /backgroundColor:[^,}]*(\w+Surface\b|toneSurface\()/.test(tag) &&
      /<(App)?Text\b/.test(children)
    );
  }).length;
}

describe("queue status has one version (H29, H38, H55)", () => {
  it("names a queue stage in one place", () => {
    expect(
      naming(/["']queueStatus(Waiting|Called|InRoom|Presenting|Completed|Disqualified)["']/).filter(
        (name) => name !== "lib/i18n.tsx",
      ),
    ).toEqual(["lib/projects.ts"]);
  });

  it("words the called-to-the-door banner in one place", () => {
    expect(naming(/["']teamDetailAtDoor["']/)).toEqual(["components/queue-called-banner.tsx"]);
  });

  it("draws every status pill with StatusPill", () => {
    const byHand = sources
      .filter(({ name, text }) => name !== "components/native-ui.tsx" && handDrawnPills(text) > 0)
      .map(({ name }) => name);
    expect(byHand).toEqual([]);
  });

  it("recognises a pill drawn by hand", () => {
    expect(
      handDrawnPills(`<View style={{ backgroundColor: colors.accentSurface, borderRadius: radius.full }}>
        <Text>{label}</Text>
      </View>`),
    ).toBe(1);
  });
});
