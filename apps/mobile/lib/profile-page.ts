/**
 * The profile page's model (H7, H55, #935). The page has no native scroll view: one offset drives
 * it, negative while the pull stretches it. Every frame of the header (avatar, photo, name,
 * status) is computed from that offset, the photo's expansion and the layout at rest, which is
 * itself computed from the safe area and the pane, never measured while anything moves.
 */

export type ProfileRect = { left: number; top: number; width: number; height: number };

const clamp01 = (value: number) => {
  "worklet";
  return Math.min(1, Math.max(0, value));
};
const ramp = (value: number, from: number, to: number) => {
  "worklet";
  return clamp01((value - from) / (to - from));
};
const smooth = (value: number) => {
  "worklet";
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};
const mix = (from: number, to: number, progress: number) => {
  "worklet";
  return from + (to - from) * progress;
};

/** Offsets from the bar's button row centre, for the 100 pt avatar they were measured with. */
const AVATAR_BELOW_ROW = 40;
const REFERENCE_AVATAR = 100;
/** The name starts `space.md` under the avatar, and the status `space.xxs` under the name. */
const NAME_TOP_BELOW_ROW = 102;
const STATUS_BELOW_NAME = 4;
/** The page's own content begins this far under the header's last line (status, else name). */
const CONTENT_BELOW_HEADER = 20;
/** The name shrinks into the bar's title over the last 36 pt before it docks. */
const TITLE_MORPH = 36;
/** The status fades out while the name nears the bar, gone 10 pt before it docks. */
/** Docked as a two-line bar title: the name above the row's centre, the role under it. */
const DOCKED_NAME_ABOVE_ROW = 9;
const DOCKED_STATUS_GAP = 19;
export const PROFILE_DOCKED_STATUS_SIZE = 13;
/** The collapsed header's foot, from the row's centre: the page's content docks under it. */
const HEADER_BOTTOM = 26;
export const PROFILE_NAME_SIZE = 28;
export const PROFILE_STATUS_SIZE = 17;
export const PROFILE_TITLE_NAME_SIZE = 17;
export const PROFILE_NAME_LINE = 34;
export const PROFILE_STATUS_LINE = 22;
/** The bar's keys and its title keep this far from the band's edges. */
const BAR_EDGE = 16;

export type ProfilePageLayout = {
  rowCentreY: number;
  bandLeft: number;
  bandWidth: number;
  /** The open photo's width: the whole page, under a side column too (H55). */
  photoWidth: number;
  avatar: ProfileRect;
  nameCentreY: number;
  statusCentreY: number;
  contentTop: number;
  /** Where the content reaches the collapsed header's foot: the release's collapsed stop. */
  collapsedScroll: number;
  /** How far a dropped avatar rides the page before the suck-in starts: the drop below the keys. */
  suctionCarry: number;
};

/** A header text as the system laid it out, at the reader's text size. */
export type ProfileTextBox = { width: number; height: number; lines: number };

/**
 * The header at rest, in the page's coordinates. `drop` lowers it for a control in the bar's row
 * that the avatar would touch.
 */
export function profilePageLayout({
  bandLeft,
  bandWidth,
  pageWidth = bandLeft + bandWidth,
  avatarSize,
  rowCentreY,
  nameHeight = PROFILE_NAME_LINE,
  statusHeight = PROFILE_STATUS_LINE,
  drop = 0,
  hasStatus = true,
}: {
  bandLeft: number;
  bandWidth: number;
  /** The whole page's width, side columns included. */
  pageWidth?: number;
  avatarSize: number;
  /** The bar's button row centre, where the docked title sits. */
  rowCentreY: number;
  nameHeight?: number;
  statusHeight?: number;
  drop?: number;
  /** Without a status line the content moves up under the name. */
  hasStatus?: boolean;
}): ProfilePageLayout {
  const row = rowCentreY + drop;
  const grow = avatarSize - REFERENCE_AVATAR;
  const centreX = bandLeft + bandWidth / 2;
  const avatarCentreY = row + AVATAR_BELOW_ROW + grow / 2;
  const nameTop = row + NAME_TOP_BELOW_ROW + grow;
  const nameCentreY = nameTop + nameHeight / 2;
  const statusCentreY = nameTop + nameHeight + STATUS_BELOW_NAME + statusHeight / 2;
  const headerFoot = hasStatus ? statusCentreY + statusHeight / 2 : nameTop + nameHeight;
  const contentTop = headerFoot + CONTENT_BELOW_HEADER;
  return {
    rowCentreY,
    bandLeft,
    bandWidth,
    photoWidth: pageWidth,
    suctionCarry: drop,
    avatar: {
      left: centreX - avatarSize / 2,
      top: avatarCentreY - avatarSize / 2,
      width: avatarSize,
      height: avatarSize,
    },
    nameCentreY,
    statusCentreY,
    contentTop,
    collapsedScroll: Math.max(nameCentreY - rowCentreY, contentTop - (rowCentreY + HEADER_BOTTOM)),
  };
}

/** The page's content height: always room to rest collapsed, so the avatar never rests half-drawn. */
export function profilePageContentHeight(
  contentBottom: number,
  viewport: number,
  layout: ProfilePageLayout,
) {
  return Math.max(viewport, contentBottom, viewport + layout.collapsedScroll);
}

const SUCTION_RADIUS_EXPONENT = 0.85;

/**
 * The scroll over which the avatar at `rest` is drawn into `island`: its centre's way to the
 * island's, so it keeps the page's pace and never outruns the name under it.
 */
export function profileSuctionDistance(rest: ProfileRect, island: ProfileRect) {
  return Math.max(1, rest.top + rest.height / 2 - (island.top + island.height / 2));
}

export type ProfileSuctionPose = {
  /** 0…1: the avatar drawn into the island. */
  suction: number;
  centreX: number;
  centreY: number;
  radius: number;
  /** The black's own alpha: in over the first 8 pt of scroll, out as the avatar disappears. */
  alpha: number;
  /** Black over the photo, the island's shade over it, and the blurred copy's alpha. */
  darkening: number;
  islandShade: number;
  softCopy: number;
};

/** The avatar at `scroll` past the top, drawn into `island` (all in the page's coordinates). */
export function profileSuctionPose(
  scroll: number,
  rest: ProfileRect,
  island: ProfileRect,
  distance: number,
  carry = 0,
): ProfileSuctionPose {
  "worklet";
  // A dropped avatar first rides the page unchanged, so the join starts where an undropped one's does.
  const ride = Math.min(Math.max(0, scroll), carry);
  const s = Math.max(0, scroll - carry);
  const suction = ramp(s, 0, Math.max(1, distance - carry));
  const restRadius = rest.width / 2;
  return {
    suction,
    centreX: mix(rest.left + restRadius, island.left + island.width / 2, suction),
    centreY: mix(rest.top + rest.height / 2 - ride, island.top + island.height / 2, suction),
    radius: restRadius * (1 - suction) ** SUCTION_RADIUS_EXPONENT,
    alpha: smooth(ramp(s, 0.5, 8)) * (1 - smooth(ramp(suction, 0.96, 1))),
    darkening: smooth(ramp(suction, 0.25, 0.8)),
    islandShade: smooth(ramp(suction, 0, 0.3)),
    softCopy: smooth(ramp(suction, 0.05, 0.35)),
  };
}

export const PROFILE_PULL_EXPAND = 120;
export const PROFILE_PULL_COLLAPSE = -50;
export const PROFILE_PULL_GALLERY = 32;

/** `d` points of finger travel past an edge stretch the page by `0.55·d / (1 + d/600)`. */
export function profilePullResistance(distance: number) {
  "worklet";
  const d = Math.max(0, distance);
  return (0.55 * d) / (1 + d / 600);
}

/** The photo's shape leads the expansion and undershoots a close. */
export function profilePhotoGrowthAt(expand: number) {
  "worklet";
  const x = Math.max(expand, 0);
  return x + 0.8 * x * (1 - x) + Math.min(expand, 0) * 0.8;
}

/** The open photo runs this far under its square: the name and status sit on that foot. */
export const PROFILE_PHOTO_FOOT = 60;
/** The blur and shade at the open photo's foot, under the titles. */
export const PROFILE_PHOTO_FOOT_BLUR = 88;
/**
 * Android has no blur to quiet the photo under the titles. Its shade starts higher and eases in, so
 * no edge shows, and stays translucent; white titles still read on a white photo.
 */
export const PROFILE_PHOTO_FOOT_SHADE = {
  height: 168,
  stops: [
    [0, 0],
    [0.2, 0.05],
    [0.4, 0.19],
    [0.6, 0.41],
    [0.82, 0.63],
    [1, 0.7],
  ],
} as const;
/** On the open photo the name and status sit at its foot, from its leading edge. */
const ON_PHOTO_INSET = 16;
const ON_PHOTO_NAME_ABOVE_BOTTOM = 44;
const ON_PHOTO_STATUS_ABOVE_BOTTOM = 21;
const ON_PHOTO_NAME_SCALE = 0.8;
const ON_PHOTO_STATUS_SCALE = 16 / PROFILE_STATUS_SIZE;
/** The page's first line under the open photo. */
const CONTENT_BELOW_PHOTO = 15;

export type ProfilePhotoPose = {
  growth: number;
  rect: ProfileRect;
  topRadius: number;
  bottomRadius: number;
  /** 0…1: white glyphs and the top's dimming over the photo. */
  overPhoto: number;
  /** What the page below the header moves down by. */
  contentShift: number;
  shown: boolean;
  /** How much of the island's black shows while a photo closes on a scrolled page. */
  suctionVisibility: number;
  /** 0…1: the blur and shade at the open photo's foot. */
  foot: number;
};

/** The open photo's frame at a stretch of `stretch`: full width, from the screen's top. */
export function profileOpenPhotoRect(layout: ProfilePageLayout, stretch: number): ProfileRect {
  "worklet";
  return {
    left: -stretch / 2,
    top: 0,
    width: layout.photoWidth + stretch,
    height: layout.photoWidth + PROFILE_PHOTO_FOOT + stretch,
  };
}

/**
 * The photo (or the round avatar it grows from) at expansion `expand` and page offset `offset`.
 * `circle` is the round avatar where the page draws it: riding a stretch, or on its way into the
 * island; a photo closing while the page scrolls on lands there, without the close's undershoot.
 */
export function profilePhotoPose(
  expand: number,
  offset: number,
  layout: ProfilePageLayout,
  circle: ProfileRect,
  screenCornerRadius: number,
): ProfilePhotoPose {
  "worklet";
  const clamped = clamp01(expand);
  const stretch = Math.max(0, -offset);
  const scrolled = Math.max(0, offset);
  const growth =
    scrolled > 0 ? Math.max(0, profilePhotoGrowthAt(expand)) : profilePhotoGrowthAt(expand);
  const open = profileOpenPhotoRect(layout, stretch);
  const width = mix(circle.width, open.width, growth);
  const height = mix(circle.height, open.height, growth);
  const radius = Math.min(width, height) / 2;
  const shown = Math.abs(expand) > 0.0005;
  return {
    growth,
    rect: {
      left: mix(circle.left, open.left, growth),
      top: mix(circle.top, open.top - scrolled, growth),
      width,
      height,
    },
    topRadius: mix(radius, Math.min(radius, screenCornerRadius), clamped),
    bottomRadius: radius * (1 - clamped),
    overPhoto: smooth(ramp(growth, 0.72, 0.98)),
    contentShift:
      (layout.photoWidth + PROFILE_PHOTO_FOOT + CONTENT_BELOW_PHOTO - layout.contentTop) * growth,
    shown,
    suctionVisibility: shown ? 1 - smooth(ramp(growth, 0, 0.25)) : 1,
    foot: smooth(ramp(clamped, 0.05, 0.55)),
  };
}

export type ProfileTitlePose = {
  /** 0…1: the name has become the bar's title. */
  docked: number;
  nameX: number;
  nameY: number;
  nameScale: number;
  statusX: number;
  statusY: number;
  statusScale: number;
  /** The one-line title that replaces a name too wide to only shrink, and the name's own alpha. */
  nameAlpha: number;
  lineAlpha: number;
  /** The same for the status: a truncated subtitle line in the bar's room. */
  statusAlpha: number;
  statusLineAlpha: number;
  /** 0…1: the titles sit on the open photo, in white. */
  onPhoto: number;
};

/** How far in from each side of the band the bar's keys reach (pt). */
export type ProfileTitleRoom = { left: number; right: number };

/** The bar's room for the docked title, between the keys on either side. */
export function profileTitleRoom(layout: ProfilePageLayout, room: ProfileTitleRoom) {
  "worklet";
  const left = Math.max(room.left, BAR_EDGE);
  return { left, width: Math.max(0, layout.bandWidth - left - Math.max(room.right, BAR_EDGE)) };
}

/**
 * The name and status: they ride the page until the name reaches the bar's button row, stay there
 * and shrink to a two-line title (name, role under it) over the last 36 pt, docking at the bar's
 * leading edge as the app's other bar titles do, so a long name keeps most of the room; on the
 * open photo they sit at its foot, leading-aligned. The boxes are the texts' at rest; `titleRoom`
 * is how far in from the band's edges the bar's keys reach, and `barScale` the bar's text size.
 */
export function profileTitlePose(
  offset: number,
  expand: number,
  contentShift: number,
  layout: ProfilePageLayout,
  name: ProfileTextBox,
  status: ProfileTextBox,
  titleRoom: ProfileTitleRoom,
  barScale = 1,
): ProfileTitlePose {
  "worklet";
  const bandMid = layout.bandLeft + layout.bandWidth / 2;
  const scroll = Math.max(0, offset) - contentShift;
  const stretch = Math.max(0, -offset);
  const nameWidth = name.width;
  const statusWidth = status.width;
  const twoLines = statusWidth > 0;
  // The bar and the photo's foot are fixed, so there the texts give back what the reader's text
  // size added beyond `barScale`.
  const nameGrowth = name.height / name.lines / PROFILE_NAME_LINE / barScale;
  const statusGrowth = status.height / status.lines / PROFILE_STATUS_LINE / barScale;
  // The role docks with the name, as a bar subtitle under it on the buttons' row.
  const lockY = layout.rowCentreY - (twoLines ? DOCKED_NAME_ABOVE_ROW * barScale : 0);
  const collapse = layout.nameCentreY - lockY;
  const docked = smooth(ramp(scroll, collapse - TITLE_MORPH, collapse));
  const ratio = PROFILE_TITLE_NAME_SIZE / PROFILE_NAME_SIZE / nameGrowth;
  const { left: roomLeft, width: room } = profileTitleRoom(layout, titleRoom);
  const usesLine = name.lines > 1 || nameWidth * ratio > room;
  const dockedX = layout.bandLeft + roomLeft + Math.min(nameWidth * ratio, room) / 2;
  const shift = (dockedX - bandMid) * docked;
  const nameScale = mix(1, ratio, docked);
  const nameY = Math.max(layout.nameCentreY - scroll, lockY) + stretch;
  const statusRatio = PROFILE_DOCKED_STATUS_SIZE / PROFILE_STATUS_SIZE / statusGrowth;
  const statusScale = mix(1, statusRatio, docked);
  // A status wider than the bar's room would spill under its keys: it crossfades to a cut line.
  const statusUsesLine = status.lines > 1 || statusWidth * statusRatio > room;
  const statusDockedX = layout.bandLeft + roomLeft + Math.min(statusWidth * statusRatio, room) / 2;
  const statusShift = (statusDockedX - bandMid) * docked;
  const statusGap = mix(
    layout.statusCentreY - layout.nameCentreY,
    DOCKED_STATUS_GAP * barScale,
    docked,
  );
  const statusY = nameY + statusGap;
  const onPhoto = clamp01(profilePhotoGrowthAt(expand));
  // H55: measured from the page's first row and not from the open photo, whose foot the row only
  // reaches at the end: titles bound for it crossed the rows on the way.
  const photoBottom = layout.contentTop + contentShift - offset - CONTENT_BELOW_PHOTO;
  const leading = layout.bandLeft + ON_PHOTO_INSET;
  const photoNameScale = ON_PHOTO_NAME_SCALE / nameGrowth;
  const photoStatusScale = ON_PHOTO_STATUS_SCALE / statusGrowth;
  const photoNameX = leading + (nameWidth * photoNameScale) / 2 - bandMid;
  const photoStatusX = leading + (statusWidth * photoStatusScale) / 2 - bandMid;
  // Wrapped lines grow upwards on the photo, so the name never covers the status (H55).
  const photoStatusRise =
    (status.height * photoStatusScale * (status.lines - 1)) / status.lines / 2;
  const photoNameRise =
    (name.height * photoNameScale * (name.lines - 1)) / name.lines / 2 + 2 * photoStatusRise;
  return {
    docked,
    nameX: mix(shift, photoNameX, onPhoto),
    nameY: mix(nameY, photoBottom - ON_PHOTO_NAME_ABOVE_BOTTOM * barScale - photoNameRise, onPhoto),
    nameScale: mix(nameScale, photoNameScale, onPhoto),
    statusX: mix(statusShift, photoStatusX, onPhoto),
    statusY: mix(
      statusY,
      photoBottom - ON_PHOTO_STATUS_ABOVE_BOTTOM * barScale - photoStatusRise,
      onPhoto,
    ),
    statusScale: mix(statusScale, photoStatusScale, onPhoto),
    nameAlpha: usesLine ? mix(smooth(ramp(1 - docked, 0.3, 0.5)), 1, onPhoto) : 1,
    lineAlpha: usesLine ? (1 - smooth(ramp(1 - docked, 0.5, 0.7))) * (1 - onPhoto) : 0,
    statusAlpha: statusUsesLine ? mix(smooth(ramp(1 - docked, 0.3, 0.5)), 1, onPhoto) : 1,
    statusLineAlpha: statusUsesLine ? (1 - smooth(ramp(1 - docked, 0.5, 0.7))) * (1 - onPhoto) : 0,
    onPhoto,
  };
}

/**
 * H55: the band the header centres on. Only the part of the system's side column the page covers
 * narrows it: a page laid out beside the column (Account, next to the tab column) already ends
 * before it, while a full-bleed page (a person's profile) runs under it.
 */
export function profileBand({
  originX,
  pageWidth,
  side,
  windowWidth,
}: {
  originX: number;
  pageWidth: number;
  side: { left: number; right: number };
  windowWidth: number;
}): { bandLeft: number; bandWidth: number } {
  const coveredLeft = Math.max(0, side.left - originX);
  const coveredRight = Math.max(0, originX + pageWidth - (windowWidth - side.right));
  return { bandLeft: coveredLeft, bandWidth: Math.max(0, pageWidth - coveredLeft - coveredRight) };
}
