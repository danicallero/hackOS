import { describe, expect, it } from "vitest";
import { isListed, previewWithDraft, publicName, shareFacts } from "./guided-profile";
import { invalidSocialIds, savedSocials } from "./social-links";

const ids = (facts: ReturnType<typeof shareFacts>) => facts.map(({ id }) => id);

describe("guided profile (H55)", () => {
  it("abbreviates the surname by code point, like the API", () => {
    expect(publicName({ name: " Ada ", surname: " 𝒵eta " }, false)).toBe("Ada 𝒵.");
    expect(publicName({ name: "Ada", surname: "  " }, false)).toBe("Ada");
    expect(publicName({ name: "Ada", surname: "Zeta" }, true)).toBe("Ada Zeta");
  });

  it("says only what sharing does for this person, and always how to stop", () => {
    expect(ids(shareFacts({ participant: false }))).toEqual(["contacts", "screens", "off"]);
    expect(ids(shareFacts({ participant: true, listed: true }))).toEqual([
      "contacts",
      "screens",
      "gallery",
      "listed",
      "off",
    ]);
    expect(isListed({ activities: [], enterprises: [{}] })).toBe(true);
    expect(isListed({ activities: [] })).toBe(false);
  });

  it("previews only what the draft would show", () => {
    const preview = {
      displayName: "Uxía P.",
      socials: [
        { kind: "github", url: "https://github.com/uxia" },
        { kind: "x", url: "https://x.com/old" },
      ],
      projects: [{ id: 1 }],
      challenges: [{ id: 2 }],
    };
    const draft = {
      showSurname: true,
      showPhoto: false,
      showProject: false,
      showGithub: false,
      showDiscord: true,
      shareCv: null,
      headline: " Backend ",
      bio: "",
      locationNote: "",
      socials: [{ kind: "x", url: " https://x.com/uxia " }],
    };
    const me = { name: "Uxía", surname: "Prol", image: "/photo" };
    expect(previewWithDraft({ preview }, draft, me)).toMatchObject({
      displayName: "Uxía Prol",
      photoUrl: null,
      headline: "Backend",
      bio: null,
      cvUrl: null,
      socials: [{ kind: "x", url: "https://x.com/uxia" }],
      projects: [],
      challenges: [],
    });
  });

  it("saves no empty or GitHub link, and names the ones the server would refuse", () => {
    const links = [
      { id: "a", kind: "website", url: "https://uxia.example" },
      { id: "b", kind: "other", url: "https://uxia.example" },
      { id: "c", kind: "website", url: "nothing here" },
      { id: "d", kind: "github", url: "nothing here" },
      { id: "e", kind: "x", url: " " },
    ];
    expect(savedSocials(links).map(({ url }) => url)).toEqual([
      "https://uxia.example",
      "https://uxia.example",
      "nothing here",
    ]);
    expect(invalidSocialIds(links)).toEqual(["b", "c"]);
  });
});
