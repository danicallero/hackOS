import {
  PROFILE_NAME_LINE,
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
