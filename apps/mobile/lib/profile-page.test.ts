import {
  PROFILE_NAME_LINE,
  profileBand,
  profileOpenPhotoRect,
  profilePageLayout,
  profileTitlePose,
} from "@/lib/profile-page";

// A folded Duo: a 64 pt system column on the right of a 400 pt page.
const layout = profilePageLayout({
  bandLeft: 0,
  bandWidth: 336,
  pageWidth: 400,
  avatarSize: 100,
  rowCentreY: 34,
});

describe("profile page beside a side column (H55)", () => {
  it("opens the photo across the whole page, under the column too", () => {
    const photo = profileOpenPhotoRect(layout, 0);
    expect(photo.left).toBeCloseTo(0);
    expect(photo.width).toBe(400);
  });

  it("raises a wrapped name on the open photo so it clears the status", () => {
    const room = { left: 0, right: 0 };
    const one = profileTitlePose(0, 1, 0, layout, 200, 1, 120, room);
    const two = profileTitlePose(0, 1, 0, layout, 200, 2, 120, room);
    expect(two.statusY).toBe(one.statusY);
    expect(one.nameY - two.nameY).toBeGreaterThan(PROFILE_NAME_LINE / 4);
  });

  it("moves the header down for a wrapped name", () => {
    const wrapped = profilePageLayout({
      bandLeft: 0,
      bandWidth: 336,
      avatarSize: 100,
      rowCentreY: 34,
      nameLines: 2,
    });
    expect(wrapped.contentTop - layout.contentTop).toBe(PROFILE_NAME_LINE);
  });
});

describe("profileBand (H55)", () => {
  const side = { left: 0, right: 80 };
  it("narrows a full-bleed page by the side column it runs under", () => {
    expect(profileBand({ originX: 0, pageWidth: 440, side, windowWidth: 440 })).toEqual({
      bandLeft: 0,
      bandWidth: 360,
    });
  });
  it("keeps the whole width of a page that already ends before the column", () => {
    expect(profileBand({ originX: 0, pageWidth: 360, side, windowWidth: 440 })).toEqual({
      bandLeft: 0,
      bandWidth: 360,
    });
  });
  it("clears a leading column the page covers", () => {
    expect(
      profileBand({ originX: 0, pageWidth: 440, side: { left: 80, right: 0 }, windowWidth: 440 }),
    ).toEqual({ bandLeft: 80, bandWidth: 360 });
  });
});
