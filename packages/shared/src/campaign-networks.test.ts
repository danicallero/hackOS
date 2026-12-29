import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_NETWORK_RULES,
  type CampaignPostContent,
  type CampaignPostFile,
  campaignPostProblems,
  campaignSentText,
  campaignTextLength,
} from "./campaign-networks.js";

const MB = 1_000_000;

const image = (change: Partial<CampaignPostFile> = {}): CampaignPostFile => ({
  ...{ id: 1, kind: "image", mimeType: "image/png", sizeBytes: MB, durationMs: null },
  ...{ width: 1080, height: 1080 },
  ...change,
});
const video = (seconds = 10, change: Partial<CampaignPostFile> = {}): CampaignPostFile => ({
  ...{ id: 2, kind: "video", mimeType: "video/mp4", sizeBytes: MB, durationMs: seconds * 1000 },
  ...{ width: 1080, height: 1920 },
  ...change,
});
const images = (count: number) => Array.from({ length: count }, (_, id) => image({ id }));

type Where = `${CampaignPostContent["network"]} ${CampaignPostContent["placement"]}`;

function reasons(where: Where, files: CampaignPostFile[], text = "") {
  const [network, placement] = where.split(" ") as [
    CampaignPostContent["network"],
    CampaignPostContent["placement"],
  ];
  return campaignPostProblems({ network, placement, text, files }).map(({ reason }) => reason);
}

describe("what a forum asks for (#1420)", () => {
  const inForum = (title: string, tagCount: number, text = "Hi") => {
    const tags = Array.from({ length: tagCount }, (_, id) => ({ id: String(id), name: "Tag" }));
    const thread = { title, tags };
    return campaignPostProblems({
      ...{ network: "discord", placement: "feed", text, files: [], thread },
    }).map(({ reason }) => reason);
  };

  it("takes a title and up to five tags", () => {
    expect(inForum("First steps", 5)).toEqual([]);
    expect(inForum("", 6)).toEqual(["title_missing", "too_many_tags"]);
    expect(inForum("", 0, "")).toEqual(["title_missing", "empty"]);
  });
});

describe("who a post in Discord notifies (#1420)", () => {
  const role = { kind: "role", id: "7", name: "Hacker" } as const;
  const person = { kind: "person", id: "8", name: "Ana" } as const;

  it("is named after the text, and counts in its length", () => {
    expect(campaignSentText({ text: "Hi" })).toBe("Hi");
    expect(campaignSentText({ text: "Hi", mentions: [role, person] })).toBe("Hi\n\n<@&7> <@8>");
    const problems = (length: number, mentions = [role]) =>
      campaignPostProblems({
        ...{ network: "discord", placement: "feed", files: [], mentions },
        text: "a".repeat(length),
      }).map(({ reason }) => reason);
    expect(problems(1993)).toEqual([]);
    expect(problems(1994)).toEqual(["text_too_long"]);
    expect(problems(0)).toEqual(["empty"]);
  });

  it("lets only the chosen one notify everybody, not what the text says", () => {
    const text = "Doors @everyone a@here.org";
    const here = { kind: "all" as const, id: "here" };
    expect(campaignSentText({ text, mentions: [role] })).toBe(`${text}\n\n<@&7>`);
    expect(campaignSentText({ text, mentions: [here] })).toBe(
      "Doors @\u200beveryone a@\u200bhere.org\n\n@here",
    );
  });

  it.each([
    ["https://medium.com/@hereforcode", "https://medium.com/%40hereforcode"],
    ["[a](HTTPS://a.org?by=@everyone) @here", "[a](HTTPS://a.org?by=%40everyone) @\u200bhere"],
    ["https://a.org/@ana", "https://a.org/@ana"],
  ])("keeps the link of %s working in a post for everyone", (text, sent) => {
    const all = { kind: "all" as const, id: "everyone" };
    expect(campaignSentText({ text, mentions: [all] })).toBe(`${sent}\n\n@everyone`);
    expect(campaignSentText({ text })).toBe(text);
  });
});

describe("what each network takes (#1420)", () => {
  it.each<[string, Where, CampaignPostFile[], string]>([
    ["a post of 1080x1350", "instagram feed", [image({ height: 1350 })], "Hi"],
    ["a link preview of 1200x628", "instagram feed", [image({ width: 1200, height: 628 })], ""],
    ["a carousel with a video", "instagram feed", [image(), video(90)], "a".repeat(2200)],
    ["a story image", "instagram story", [image({ height: 1920 })], ""],
    ["a story video", "instagram story", [video(60)], ""],
    ["a reel", "instagram reel", [video(900)], "Hi"],
    ["only text on LinkedIn", "linkedin feed", [], "a".repeat(3000)],
    ["20 images on LinkedIn", "linkedin feed", images(20), ""],
    ["a video on LinkedIn", "linkedin feed", [video()], ""],
    ["a video on Discord", "discord feed", [video()], ""],
    ["a video beside a WebP", "discord feed", [video(), image({ mimeType: "image/webp" })], ""],
    ["only text on X", "x feed", [], "a".repeat(280)],
    ["a WebP on X", "x feed", [image({ mimeType: "image/webp", sizeBytes: 5 * MB })], ""],
    ["half a second on X", "x feed", [video(0.5)], ""],
  ])("takes %s", (_name, where, files, text) => {
    expect(reasons(where, files, text)).toEqual([]);
  });

  it.each<[string, Where, CampaignPostFile[], string, string]>([
    ["nothing at all", "x feed", [], "", "empty"],
    ["a story on LinkedIn", "linkedin story", [image()], "", "placement_not_supported"],
    ["a reel on X", "x reel", [video()], "", "placement_not_supported"],
    ["only text on Instagram", "instagram feed", [], "Hi", "file_missing"],
    ["2,201 characters", "instagram feed", [image()], "a".repeat(2201), "text_too_long"],
    ["3,001 characters", "linkedin feed", [], "a".repeat(3001), "text_too_long"],
    ["281 characters", "x feed", [], "a".repeat(281), "text_too_long"],
    ["text in a story", "instagram story", [image()], "Hi", "text_not_shown"],
    ["two files in a story", "instagram story", images(2), "", "too_many_files"],
    ["21 images", "x feed", images(21), "", "too_many_files"],
    ["a video beside an image", "linkedin feed", [image(), video()], "", "video_not_alone"],
    ["a lone video", "instagram feed", [video()], "", "video_needs_reel"],
    ["an image as a reel", "instagram reel", [image()], "", "reel_needs_video"],
    ["WebP", "instagram feed", [image({ mimeType: "image/webp" })], "", "type_not_supported"],
    ["WebP", "linkedin feed", [image({ mimeType: "image/webp" })], "", "type_not_supported"],
    ["over 5 MB", "x feed", [image({ sizeBytes: 5 * MB + 1 })], "", "file_too_heavy"],
    ["over 8 MB", "instagram feed", [image({ sizeBytes: 8 * MB + 1 })], "", "file_too_heavy"],
    [
      "over 100 MB",
      "instagram story",
      [video(9, { sizeBytes: 100 * MB + 1 })],
      "",
      "file_too_heavy",
    ],
    ["over 20 MB", "discord feed", [image({ sizeBytes: 20 * MB + 1 })], "", "file_too_heavy"],
    ["11 images", "discord feed", images(11), "", "too_many_files"],
    ["2,001 characters", "discord feed", [], "a".repeat(2001), "text_too_long"],
    [
      "over 25 MB together",
      "discord feed",
      [image({ sizeBytes: 13 * MB }), image({ sizeBytes: 12 * MB + 1 })],
      "",
      "files_too_heavy",
    ],
    ["a tiny image", "linkedin feed", [image({ width: 551 })], "", "dimensions_not_supported"],
    [
      "too many pixels",
      "linkedin feed",
      [image({ width: 6100, height: 6000 })],
      "",
      "dimensions_not_supported",
    ],
    ["a tall image", "instagram feed", [image({ height: 1920 })], "", "proportions_not_supported"],
    ["a wide image", "instagram feed", [image({ width: 2160 })], "", "proportions_not_supported"],
    ["a thin video", "x feed", [video(9, { width: 600 })], "", "proportions_not_supported"],
    ["2 seconds", "instagram reel", [video(2)], "", "duration_not_supported"],
    ["61 seconds", "instagram story", [video(61)], "", "duration_not_supported"],
    [
      "91 seconds in a carousel",
      "instagram feed",
      [image(), video(91)],
      "",
      "duration_not_supported",
    ],
    ["alt text on a video", "x feed", [video(9, { altText: "A" })], "", "alt_text_not_supported"],
    [
      "alt text in a story",
      "instagram story",
      [image({ altText: "A" })],
      "",
      "alt_text_not_supported",
    ],
  ])("refuses %s (%s)", (_name, where, files, text, reason) => {
    expect(reasons(where, files, text)).toEqual([reason]);
  });

  it("says which file is wrong", () => {
    const files = [image({ id: 7 }), image({ id: 8, mimeType: "image/webp" })];
    const post = { network: "instagram", placement: "feed", text: "", files } as const;
    expect(campaignPostProblems(post)).toEqual([{ assetId: 8, reason: "type_not_supported" }]);
  });

  it("never lets a draft be shorter than what a network takes", () => {
    const longest = Object.values(CAMPAIGN_NETWORK_RULES)
      .flatMap((placements) => Object.values(placements))
      .map(({ maxText }) => maxText ?? 0);
    expect(Math.max(...longest)).toBe(3000);
  });
});

describe("how long a text is (#1420)", () => {
  it.each([
    ["¡Inscríbete ya!", 15],
    ["日本", 4],
    ["👩‍👩‍👧", 2],
    ["🇪🇸 1️⃣", 5],
    ["cafe\u0301", 4],
    ["See https://example.com/a/very/long/address/of/the/event.", 28],
    ["(https://example.com)", 25],
    ["example.com", 23],
    ["Fin. Luego", 10],
    ["a\nb", 3],
  ])("counts %s as X does", (text, length) => {
    expect(campaignTextLength("x", text)).toBe(length);
  });

  it("counts plain characters anywhere else", () => {
    expect(campaignTextLength("linkedin", "https://example.com/abcdefghijk")).toBe(31);
  });

  it("is quick with a hostile text", () => {
    const started = performance.now();
    campaignTextLength("x", "http://.".repeat(375));
    campaignTextLength("x", ".".repeat(3000));
    expect(performance.now() - started).toBeLessThan(500);
  });
});
