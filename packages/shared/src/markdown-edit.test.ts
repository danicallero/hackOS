import { describe, expect, it } from "vitest";
import {
  continueList,
  insertLink,
  plainPreview,
  plainText,
  styledRuns,
  toggleHeading,
  toggleList,
  toggleWrap,
} from "./markdown-edit.js";

describe("markdown editing", () => {
  it("wraps a selection and unwraps it again", () => {
    const bold = toggleWrap("say hello now", { start: 4, end: 9 }, "**");
    expect(bold.text).toBe("say **hello** now");
    expect(toggleWrap(bold.text, bold.selection, "**").text).toBe("say hello now");
  });

  it("opens an empty pair around the cursor", () => {
    const edit = toggleWrap("ab", { start: 1, end: 1 }, "*");
    expect(edit).toEqual({ text: "a**b", selection: { start: 2, end: 2 } });
  });

  it("makes a link and selects its address", () => {
    const edit = insertLink("see docs", { start: 4, end: 8 });
    expect(edit.text).toBe("see [docs](https://)");
    expect(edit.text.slice(edit.selection.start, edit.selection.end)).toBe("https://");
  });

  it("toggles a heading on the touched line only, replacing another depth", () => {
    const h1 = toggleHeading("one\ntwo", { start: 5, end: 5 }, 1);
    expect(h1.text).toBe("one\n# two");
    expect(toggleHeading(h1.text, h1.selection, 2).text).toBe("one\n## two");
    expect(toggleHeading("one\n# two", { start: 5, end: 5 }, 1).text).toBe("one\ntwo");
  });

  it("keeps a bare cursor on its character, without selecting the line", () => {
    const caret = { start: 7, end: 7 };
    const listed = toggleList("one\ntwo", caret, false);
    expect(listed).toEqual({ text: "one\n- two", selection: { start: 9, end: 9 } });
    const heading = toggleHeading(listed.text, listed.selection, 1);
    expect(heading).toEqual({ text: "one\n# two", selection: { start: 9, end: 9 } });
    expect(toggleHeading(heading.text, heading.selection, 1)).toEqual({
      text: "one\ntwo",
      selection: caret,
    });
  });

  it("puts the cursor after the marker on an empty first line", () => {
    expect(toggleList("\nb", { start: 0, end: 0 }, false)).toEqual({
      text: "- \nb",
      selection: { start: 2, end: 2 },
    });
  });

  it("leaves the cursor in the text of an empty link", () => {
    expect(insertLink("", { start: 0, end: 0 })).toEqual({
      text: "[](https://)",
      selection: { start: 1, end: 1 },
    });
  });

  it("numbers every selected line and removes the list when all are listed", () => {
    const numbered = toggleList("a\nb\nc", { start: 0, end: 5 }, true);
    expect(numbered.text).toBe("1. a\n2. b\n3. c");
    expect(toggleList(numbered.text, numbered.selection, true).text).toBe("a\nb\nc");
  });

  it("switches a bulleted line to a numbered one", () => {
    expect(toggleList("- a", { start: 0, end: 3 }, true).text).toBe("1. a");
  });
});

describe("styledRuns", () => {
  const join = (text: string) =>
    styledRuns(text)
      .map((run) => run.text)
      .join("");

  it("keeps every character, so the cursor stays where it was typed", () => {
    const text = "# Title\n\nSome **bold** and *it* with [a link](https://x.y)\n- item\n1. one\n";
    expect(join(text)).toBe(text);
  });

  it("styles headings, emphasis and links and mutes their markers", () => {
    expect(styledRuns("## Hi\n**b**")).toEqual([
      { text: "## ", kind: "marker" },
      { text: "Hi\n", kind: "h2" },
      { text: "**", kind: "marker" },
      { text: "b", kind: "bold" },
      { text: "**", kind: "marker" },
    ]);
  });
});

describe("continueList", () => {
  const press = (text: string, at: number) =>
    continueList(text, `${text.slice(0, at)}\n${text.slice(at)}`, { start: at, end: at });

  it("starts the next bullet", () => {
    expect(press("- one", 5)).toEqual({ text: "- one\n- ", selection: { start: 8, end: 8 } });
  });

  it("starts the next number", () => {
    expect(press("1. one\n2. two", 13)?.text).toBe("1. one\n2. two\n3. ");
  });

  it("ends the list on an empty item", () => {
    expect(press("- one\n- ", 8)).toEqual({ text: "- one\n", selection: { start: 6, end: 6 } });
  });

  it("leaves other lines alone", () => {
    expect(press("plain", 5)).toBeNull();
  });
});

describe("plainText (H45)", () => {
  it("drops the markers and keeps lines, lists and link addresses", () => {
    expect(
      plainText(
        "# Dinner\n\n* Have your **badge** ready\n- *One* serving\n\n[Menu](https://x.y) [](https://z.y)",
      ),
    ).toBe("Dinner\n\n- Have your badge ready\n- One serving\n\nMenu (https://x.y) https://z.y");
  });
});

describe("plainPreview (H48)", () => {
  it("drops the markers of the first line with words", () => {
    expect(plainPreview("\n## [google](https://google.com) **now**\nmore")).toBe("google now");
    expect(plainPreview("")).toBeUndefined();
  });
});
