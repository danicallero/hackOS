import { describe, expect, it } from "vitest";
import { handleOf, socialUrlOf, urlForHandle } from "./social-links";

// #934, #935: web and mobile editors reduce stored or pasted links to the handle.
describe("handleOf", () => {
  it("keeps only the handle of a stored or pasted address", () => {
    expect(handleOf("https://instagram.com/maria", "instagram.com/")).toBe("maria");
    expect(handleOf("https://www.x.com/maria", "x.com/")).toBe("maria");
    expect(handleOf("linkedin.com/in/maria-p", "linkedin.com/in/")).toBe("maria-p");
    expect(handleOf("maria", "instagram.com/")).toBe("maria");
    expect(handleOf("", "x.com/")).toBe("");
  });
});

describe("urlForHandle", () => {
  it("stores the full address and clears an empty handle", () => {
    expect(urlForHandle("maria-p", "linkedin.com/in/")).toBe("https://linkedin.com/in/maria-p");
    expect(urlForHandle("https://x.com/maria", "x.com/")).toBe("https://x.com/maria");
    expect(urlForHandle("", "x.com/")).toBe("");
  });
});

describe("socialUrlOf", () => {
  it("completes a bare host and refuses what is not a public https address", () => {
    expect(socialUrlOf(" ada.dev ")).toBe("https://ada.dev/");
    expect(socialUrlOf("https://ada.dev/cv")).toBe("https://ada.dev/cv");
    for (const typed of ["", "https://", "ada", "http://ada.dev", "https://a:b@ada.dev"])
      expect(socialUrlOf(typed)).toBeNull();
  });
});
