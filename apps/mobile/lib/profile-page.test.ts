import {
  PROFILE_NAME_LINE,
  PROFILE_PHOTO_FOOT_SHADE,
  PROFILE_STATUS_LINE,
  profileBand,
  profileOpenPhotoRect,
  profilePageLayout,
  profilePhotoPose,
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
    const one = profileTitlePose(0, 1, 191, layout, name, status, room);
    const two = profileTitlePose(0, 1, 191, layout, wrapped, status, room);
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

describe.each([
  ["a phone", 390, 100, 0, 1, 1],
  ["a phone with the avatar under the ticket", 390, 100, 44, 1, 1],
  ["an iPad", 820, 144, 0, 1, 1],
  ["a phone at AX5, wrapped", 390, 100, 44, 3.12, 2],
])("while the photo opens on %s (H55, #1997)", (_page, width, avatarSize, drop, scale, lines) => {
  const barScale = Math.min(scale, 1.353);
  const name = { width: 200, height: PROFILE_NAME_LINE * scale * lines, lines };
  const status = { width: 200, height: PROFILE_STATUS_LINE * scale * lines, lines };
  const header = profilePageLayout({
    bandLeft: 0,
    bandWidth: width,
    avatarSize,
    rowCentreY: 80,
    nameHeight: name.height,
    statusHeight: status.height,
    drop,
  });
  const poseAt = (expand: number, offset: number) => {
    const circle = { ...header.avatar, top: header.avatar.top - offset };
    const photo = profilePhotoPose(expand, offset, header, circle, 40);
    const titles = profileTitlePose(
      offset,
      expand,
      photo.contentShift,
      header,
      name,
      status,
      { left: 0, right: 0 },
      barScale,
    );
    return { photo, titles, rows: header.contentTop + photo.contentShift - offset };
  };

  it.each([
    0, -55, -120,
  ])("keeps the photo and both titles over the rows at offset %s", (offset) => {
    for (let expand = 0; expand <= 1; expand += 0.05) {
      const { photo, titles, rows } = poseAt(expand, offset);
      expect(photo.rect.top + photo.rect.height).toBeLessThan(rows);
      expect(titles.nameY + (name.height * titles.nameScale) / 2).toBeLessThan(rows);
      expect(titles.statusY + (status.height * titles.statusScale) / 2).toBeLessThan(rows);
    }
  });

  it("lands the titles on the open photo's foot", () => {
    const { photo, titles } = poseAt(1, 0);
    const foot = photo.rect.top + photo.rect.height;
    expect(titles.statusY).toBeLessThan(foot);
    expect(titles.nameY).toBeLessThan(titles.statusY);
    expect(titles.nameY).toBeGreaterThan(foot - 160);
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

describe("Android's shade at the open photo's foot (H55, #2067)", () => {
  const { height, stops } = PROFILE_PHOTO_FOOT_SHADE;
  const alphaAt = (aboveBottom: number) => {
    const at = 1 - aboveBottom / height;
    const next = stops.findIndex(([stop]) => stop >= at);
    const [x1, a1] = stops[next];
    const [x0, a0] = stops[Math.max(0, next - 1)];
    return x1 === x0 ? a1 : a0 + ((a1 - a0) * (at - x0)) / (x1 - x0);
  };
  const luminance = (grey: number) => ((grey + 0.055) / 1.055) ** 2.4;
  /** White text at `opacity` on a white photo under the shade. */
  const contrast = (aboveBottom: number, opacity: number) => {
    const ground = 1 - alphaAt(aboveBottom);
    const text = opacity + (1 - opacity) * ground;
    return (luminance(text) + 0.05) / (luminance(ground) + 0.05);
  };

  it("keeps the name and status readable on a white photo", () => {
    // The tops of the letters, where the shade is weakest: large bold name, 16 pt status.
    expect(contrast(56, 1)).toBeGreaterThanOrEqual(3);
    expect(contrast(28, 0.85)).toBeGreaterThanOrEqual(4.5);
  });

  it("lets the photo through and never jumps", () => {
    expect(Math.max(...stops.map(([, alpha]) => alpha))).toBeLessThanOrEqual(0.7);
    for (let above = 1; above < height; above++) {
      expect(Math.abs(alphaAt(above) - alphaAt(above - 1))).toBeLessThan(0.012);
    }
  });
});
