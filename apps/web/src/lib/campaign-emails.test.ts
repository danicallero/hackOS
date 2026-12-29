import type {
  CampaignAsset,
  CampaignDeliveryDetail,
  CampaignDeliveryProblem,
  CampaignEmailContent,
} from "@hackos/shared/campaigns";
import { describe, expect, it, vi } from "vitest";
import {
  type EmailDraftContent,
  emailChanges,
  fitsInEmail,
  rebaseDraft,
  sameDraft,
  standingProblems,
} from "./campaign-deliveries";
import { insertEmailImage, showsImage } from "./campaign-email-body";
import { emailPage } from "./campaign-email-page";

vi.mock("@/lib/i18n", () => ({ LANGS: ["es", "gl", "en"] }));

const text = (changes: Partial<CampaignEmailContent> = {}): CampaignEmailContent => ({
  subject: "Doors open",
  preheader: null,
  format: "markdown",
  body: "See you there",
  ...changes,
});
const file = (id: number) => ({ id }) as CampaignAsset;

describe("what is saved of an email (#1420)", () => {
  const from = { email: { es: text(), en: text() }, files: [file(1), file(2)], audience: null };

  it("is only what changed", () => {
    expect(emailChanges(from, from)).toEqual({});
    expect(emailChanges(from, { ...from, files: [file(2), file(1)] })).toEqual({
      items: [{ assetId: 2 }, { assetId: 1 }],
    });
    expect(
      emailChanges(from, { ...from, email: { gl: text(), en: text({ body: "Later" }) } }),
    ).toEqual({ email: { es: null, gl: text(), en: text({ body: "Later" }) } });
  });

  it("is nothing when a preheader is written and deleted", () => {
    const again = { ...from, email: { ...from.email, en: text({ preheader: "" }) } };
    expect(sameDraft(from, again)).toBe(true);
  });

  it("fits up to each limit, which for the body depends on the format", () => {
    expect(fitsInEmail(text({ subject: "x".repeat(150), preheader: "x".repeat(200) }))).toBe(true);
    expect(fitsInEmail(text({ subject: "x".repeat(151) }))).toBe(false);
    expect(fitsInEmail(text({ preheader: "x".repeat(201) }))).toBe(false);
    expect(fitsInEmail(text({ body: "x".repeat(20_001) }))).toBe(false);
    expect(fitsInEmail(text({ format: "html", body: "x".repeat(20_001) }))).toBe(true);
  });
});

describe("problems of an email (#1420)", () => {
  const standing = (
    problem: CampaignDeliveryProblem,
    draft: { en?: CampaignEmailContent; files?: CampaignAsset[] },
  ) => {
    const files = [file(1)];
    const delivery = {
      email: { en: text() },
      items: files.map((asset) => ({ asset, source: null })),
      problems: [problem],
    } as unknown as CampaignDeliveryDetail;
    return standingProblems(delivery, {
      files,
      audience: null,
      ...draft,
      email: { en: text(), ...draft },
    }).length;
  };
  const ofText = (reason: CampaignDeliveryProblem["reason"]) =>
    ({ assetId: null, language: "en", reason }) as CampaignDeliveryProblem;

  it("stay while their own field is as it was saved", () => {
    const body = text({ body: "Other" });
    const subject = text({ subject: "Other" });
    expect(standing(ofText("subject_missing"), { en: body })).toBe(1);
    expect(standing(ofText("subject_missing"), { en: subject })).toBe(0);
    expect(standing(ofText("body_invalid"), { en: subject })).toBe(1);
    expect(standing(ofText("body_invalid"), { en: body })).toBe(0);
    expect(standing(ofText("body_invalid"), { en: text({ format: "html" }) })).toBe(0);
  });

  it("about a file go away with the file, or once it is attached", () => {
    const archived = { assetId: 1, reason: "file_archived" } as CampaignDeliveryProblem;
    expect(standing(archived, {})).toBe(1);
    expect(standing(archived, { files: [] })).toBe(0);
    expect(standing(ofText("image_not_attached"), {})).toBe(1);
    expect(standing(ofText("image_not_attached"), { files: [file(1), file(2)] })).toBe(0);
  });
});

describe("an image in the body (#1420)", () => {
  const image = { format: "markdown", assetId: 7, alt: "Poster" } as const;

  it("takes the place of the selection, in its own paragraph", () => {
    expect(insertEmailImage("", { start: 0, end: 0 }, image).text).toBe("![Poster](asset:7)\n\n");
    const { text: written, selection } = insertEmailImage(
      "One two six",
      { start: 4, end: 7 },
      image,
    );
    expect(written).toBe("One\n\n![Poster](asset:7)\n\nsix");
    expect(written.slice(selection.start)).toBe("six");
  });

  it("keeps its description as text in both formats", () => {
    const alt = '"a" <b> & [c](d) *e*';
    expect(insertEmailImage("", { start: 0, end: 0 }, { ...image, alt }).text).toContain(
      String.raw`!["a" \<b> \& \[c\](d) \*e\*](asset:7)`,
    );
    expect(
      insertEmailImage("", { start: 0, end: 0 }, { ...image, alt, format: "html" }).text,
    ).toContain('alt="&quot;a&quot; &lt;b> &amp; [c](d) *e*"');
  });

  it("is not taken for another whose number starts the same", () => {
    expect(showsImage("![a](asset:71)", 7)).toBe(false);
    expect(showsImage("![a](asset:7)", 7)).toBe(true);
  });
});

describe("the page of the preview (#1420)", () => {
  const html =
    ":root { color-scheme: light dark; } @media (prefers-color-scheme: dark) { a {} } https://a.example/1";

  it("has the colors that were asked for, whichever the person uses", () => {
    expect(emailPage(html, "dark", new Map())).toBe(
      ":root { color-scheme: dark; } @media all { a {} } https://a.example/1",
    );
    expect(emailPage(html, "light", new Map())).toContain("@media not all");
  });

  it("puts each image in place of its address", () => {
    expect(emailPage(html, "dark", new Map([["https://a.example/1", "data:$&"]]))).toContain(
      "data:$&",
    );
  });
});

const draft = (ids: number[], email: EmailDraftContent["email"] = {}): EmailDraftContent => ({
  email,
  files: ids.map(file),
  audience: null,
});
const ids = ({ files }: EmailDraftContent) => files.map(({ id }) => id);

describe("saving an email over someone else's edit (#1420)", () => {
  it.each([
    ["is only mine when nobody else changed it", [1, 2], [2, 3], [1, 2], [2, 3]],
    ["adds mine to theirs", [1], [1, 2], [1, 3], [1, 3, 2]],
    ["removes what either of us removed", [1, 2, 3], [2, 3], [1, 3], [3]],
    ["attaches once what both added", [], [1], [1], [1]],
  ])("%s", (_name, from, to, latest, expected) => {
    expect(ids(rebaseDraft(draft(from), draft(to), draft(latest)))).toEqual(expected);
  });

  it("keeps the languages only they wrote, and the images any language shows", () => {
    const from = draft([1, 2], { en: text({ body: "Hi" }), gl: text({ body: "Ola" }) });
    const mine = draft([2], { en: text({ body: "asset:2" }), gl: text({ body: "Ola" }) });
    const theirs = draft([1], { en: text({ body: "Theirs" }), gl: text({ body: "asset:1" }) });
    const merged = rebaseDraft(from, mine, theirs);
    expect(merged.email).toEqual({ en: text({ body: "asset:2" }), gl: text({ body: "asset:1" }) });
    expect(ids(merged)).toEqual([1, 2]);
  });
});
