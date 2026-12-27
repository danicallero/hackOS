import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCliArgs } from "../src/cli-args.js";
import { hyperframesArgs, hyperframesEnv } from "../src/hyperframes.js";

describe("parseCliArgs", () => {
  it("collects the request, the output path and the timeout", () => {
    const command = parseCliArgs([
      "--template",
      "sample",
      "--format",
      "square",
      "--locale",
      "en",
      "--output",
      "mp4",
      "--field",
      "title=Doors open = 9:00",
      "--field",
      "subtitle=",
      "--image",
      "photo=./group=1.jpg",
      "--confirm-public",
      "winners",
      "--out",
      "renders/square.mp4",
      "--timeout",
      "60",
    ]);
    expect(command).toEqual({
      request: {
        template: "sample",
        format: "square",
        locale: "en",
        output: "mp4",
        fields: { title: "Doors open = 9:00", subtitle: "" },
        confirmedPublic: ["winners"],
      },
      images: { photo: "./group=1.jpg" },
      outPath: "renders/square.mp4",
      timeoutMs: 60_000,
    });
  });

  it.each([
    ["no output path", ["--template", "sample"], "--out is required"],
    ["a field without a value", ["--out", "a.png", "--field", "title"], "name=value"],
    ["an image without a path", ["--out", "a.png", "--image", "photo"], "--image takes name=value"],
    ["a timeout that is not a whole number", ["--out", "a.png", "--timeout", "1.5"], "whole"],
    ["an unknown option", ["--out", "a.png", "--quiet"], "quiet"],
  ])("rejects %s", (_, argv, message) => {
    expect(() => parseCliArgs(argv)).toThrow(message);
  });
});

describe("hyperframesArgs", () => {
  const job = { projectDir: "/work/.render-1", outPath: "/work/out.mp4", stillAtSeconds: 2 };

  it("renders a video with one worker and nothing from outside the composition", () => {
    expect(hyperframesArgs({ ...job, output: "mp4" })).toEqual([
      "render",
      "/work/.render-1",
      "--output",
      join("/work/.render-1", "render.mp4"),
      "--format",
      "mp4",
      "--fps",
      "30",
      "--quality",
      "looks",
      "--workers",
      "1",
      "--strict",
      "--refuse-outside-files",
    ]);
  });

  it("takes a still at the template's settled moment only", () => {
    expect(hyperframesArgs({ ...job, output: "png" })).toEqual([
      "snapshot",
      "/work/.render-1",
      "--at",
      "2",
      "--no-end",
      "--output",
      join("/work/.render-1", "still"),
    ]);
  });
});

describe("hyperframesEnv", () => {
  const job = { projectDir: "/work/.render-1", outPath: "/work/a.png", stillAtSeconds: 2 };

  it("keeps the engine's copies of a piece in the folder that is removed after the render", () => {
    expect(hyperframesEnv({ ...job, output: "png" })).toEqual({
      HYPERFRAMES_NO_TELEMETRY: "1",
      HYPERFRAMES_NO_WARM_CHECK: "1",
      HYPERFRAMES_HISTORY_ROOT: join("/work/.render-1", ".history"),
    });
  });

  it("leaves the engine's own queue only when the caller does the queueing", () => {
    expect(hyperframesEnv({ ...job, output: "mp4", parallel: true })).toHaveProperty(
      "HYPERFRAMES_RENDER_LOCK",
      "off",
    );
  });
});
