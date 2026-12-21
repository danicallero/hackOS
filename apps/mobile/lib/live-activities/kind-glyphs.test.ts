/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ACTIVITY_KINDS } from "@hackos/shared/activity-kinds";
import { ACTIVITY_KIND_GLYPHS } from "./model";

const ANDROID = join(__dirname, "../../modules/live-updates/android/src/main");

it("draws every activity kind's glyph on Android (H26)", () => {
  const art = readFileSync(join(ANDROID, "java/expo/modules/liveupdates/LiveUpdateArt.kt"), "utf8");
  for (const kind of ACTIVITY_KINDS) {
    const glyph = ACTIVITY_KIND_GLYPHS[kind];
    expect(art).toContain(`"${glyph}" -> R.drawable.hackos_live_update_${glyph}`);
    expect(existsSync(join(ANDROID, `res/drawable/hackos_live_update_${glyph}.xml`))).toBe(true);
  }
});
