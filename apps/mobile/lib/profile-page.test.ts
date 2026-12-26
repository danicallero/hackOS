import {
  PROFILE_NAME_LINE,
  PROFILE_STATUS_LINE,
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

  const room = { left: 0, right: 0 };
  const name = { width: 200, height: PROFILE_NAME_LINE, lines: 1 };
  const status = { width: 120, height: PROFILE_STATUS_LINE, lines: 1 };

  it("raises a wrapped name on the open photo so it clears the status", () => {
    const wrapped = { ...name, height: 2 * PROFILE_NAME_LINE, lines: 2 };
    const one = profileTitlePose(0, 1, 0, layout, name, status, room);
    const two = profileTitlePose(0, 1, 0, layout, wrapped, status, room);
    expect(two.statusY).toBe(one.statusY);
    expect(one.nameY - two.nameY).toBeGreaterThan(PROFILE_NAME_LINE / 4);
  });

  it("moves the header down for a wrapped name", () => {
    const wrapped = profilePageLayout({
      bandLeft: 0,
      bandWidth: 336,
      avatarSize: 100,
      rowCentreY: 34,
      nameHeight: 2 * PROFILE_NAME_LINE,
    });
    expect(wrapped.contentTop - layout.contentTop).toBe(PROFILE_NAME_LINE);
  });

  describe.each([
    ["the default size", 1, 1, 1],
    ["the largest standard size", 1.21, 1.353, 1],
    ["AX5, wrapped", 2.07, 3.12, 2],
  ])("at %s", (_size, nameScale, statusScale, lines) => {
    const nameHeight = PROFILE_NAME_LINE * nameScale * lines;
    const statusHeight = PROFILE_STATUS_LINE * statusScale * lines;
    const header = profilePageLayout({
      bandLeft: 0,
      bandWidth: 390,
      avatarSize: 100,
      rowCentreY: 80,
      nameHeight,
      statusHeight,
    });

    it("keeps the avatar, name, status and content apart", () => {
      const avatarFoot = header.avatar.top + header.avatar.height;
      const nameFoot = header.nameCentreY + nameHeight / 2;
      expect(header.nameCentreY - nameHeight / 2).toBeGreaterThan(avatarFoot);
      expect(header.statusCentreY - statusHeight / 2).toBeGreaterThanOrEqual(nameFoot - 1);
      expect(header.contentTop).toBeGreaterThan(header.statusCentreY + statusHeight / 2);
    });

    it("docks both titles at the bar's text size", () => {
      const barScale = Math.min(statusScale, 1.353);
      const docked = profileTitlePose(
        header.collapsedScroll + 200,
        0,
        0,
        header,
        { width: 150, height: nameHeight, lines },
        { width: 150, height: statusHeight, lines },
        room,
        barScale,
      );
      expect(28 * nameScale * docked.nameScale).toBeCloseTo(17 * barScale);
      expect(17 * statusScale * docked.statusScale).toBeCloseTo(13 * barScale);
    });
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
