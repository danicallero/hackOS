import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { Language } from "@hackos/shared/locale";
import {
  edgeOf,
  emiliaAs,
  type Friend,
  flatAt,
  flatSceneCss,
  friendAs,
  GOLD,
  type Tint,
} from "../blocks/cast.js";
import type { Box } from "../blocks/poster.js";
import { groundOf, pavement, shadows } from "../blocks/setting.js";
import {
  arrives,
  type Drawing,
  type Frame,
  frameOf,
  moves,
  picture,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  setting,
  shareOf,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420, H60: a prize and the project that won it, with everyone on the podium and Emilia with the
 * cup on the step of its position. The picture of the project takes the place of the podium.
 */
export const winnersTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.winners,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    prize: "Premio del público",
    project: "Marea",
    position: "1",
    team: "Os Percebes",
  },
  compose: (input) => sheetDocument(input, winnersSheet(input)),
};

const ORDINALS: Record<Language, (position: string) => string> = {
  es: (position) => `${position}.º`,
  gl: (position) => `${position}.º`,
  en: (position) => ({ "1": "1st", "2": "2nd", "3": "3rd" })[position] ?? position,
};

const VIEW: Box = { left: 38, top: -2, width: 84, height: 91 };
const CUP: readonly Tint[] = [["M80 12h30v12", GOLD]];

/** With the cup on one side, her feet are not in the middle of the drawing. */
const CUP_SIDE = 13;

interface Step {
  /** Its place, or null for a prize that is not a position. */
  position: string | null;
  left: number;
  width: number;
  height: number;
  stands: "emilia" | Friend;
}

/** From left to right, as on any podium, with how high each step is. */
const PODIUM = [
  ["2", 152],
  ["1", 214],
  ["3", 112],
] as const;
const OTHERS: readonly Friend[] = ["crab", "scallop"];

function stepsOf({ unit }: Frame, { left, width }: Box, position: string | undefined): Step[] {
  if (!position) {
    const each = width / 3;
    return (["crab", "emilia", "scallop"] as const).map((stands, index) => ({
      ...{ position: null, left: left + index * each, width: each, height: 120 * unit, stands },
    }));
  }
  const others = [...OTHERS];
  return PODIUM.map(([place, height], index) => ({
    position: place,
    left: left + (index * width) / 3,
    width: width / 3,
    height: height * unit,
    stands: place === position ? "emilia" : (others.shift() ?? "shrimp"),
  }));
}

function podium({ format, unit }: Frame, steps: readonly Step[], floor: number): Drawing {
  const drawn = steps.map(({ position, left, width, height, stands }) => {
    const isTheirs = stands === "emilia" || position === null;
    const top = floor - height;
    const digit = position
      ? `<text x="${left + width / 2}" y="${top + 84 * unit}" text-anchor="middle" font-family="Arvo" font-weight="700" font-size="${66 * unit}" fill="${shade("navy")}">${position}</text>`
      : "";
    return `<rect x="${left}" y="${top}" width="${width + 1}" height="${height}" fill="${shade(isTheirs ? "yellow" : "paper")}"/>${digit}`;
  });
  return setting("podium", format, drawn.join(""));
}

export function winnersSheet(input: TemplateInput): Sheet {
  const { fields, format, locale, images } = input;
  const frame = frameOf(input);
  const { area, body, shape, unit } = frame;
  const isWide = shape === "wide";
  const { line, stand } = groundOf(frame);
  const photo = images.project;
  const prize = fields.position
    ? `${ORDINALS[locale](fields.position)} ${fields.prize}`
    : fields.prize;
  const sponsor = [fields.sponsorLabel, fields.sponsor].filter(Boolean).join(" ");

  const half = body.left + body.width * 0.52;
  const across: Box = isWide
    ? { left: half, top: 0, width: format.width - half - 56 * unit, height: 0 }
    : { left: 56 * unit, top: 0, width: format.width - 112 * unit, height: 0 };
  const steps = stepsOf(frame, across, fields.position);
  const own = steps.find(({ stands }) => stands === "emilia") as Step;
  const tallest = { wide: 420, square: 290, post: 430, tall: 520 }[shape] * unit;
  const under = stand - own.height - tallest - 30 * unit;
  const words = stack(
    frame,
    photo
      ? isWide
        ? { ...body, width: body.width * 0.5 }
        : { ...body, top: body.top + body.height * 0.5, height: body.height * 0.5 }
      : isWide
        ? { ...area, width: half - area.left - 36 * unit, height: line - area.top - 30 * unit }
        : { ...area, height: under - area.top },
    [
      { id: "prize", text: prize, max: 58, lines: 2, color: "yellow" },
      { id: "project", text: fields.project, max: 270, lines: 4, grows: true, gap: 34 },
      { id: "team", text: fields.team, max: 50, lines: 2, gap: 36 },
      { id: "members", text: fields.members, face: "text", max: 32, lines: 4, gap: 18 },
      { id: "sponsor", text: sponsor, face: "text", max: 32, lines: 2, gap: 26 },
      { id: "edition", text: fields.edition, face: "text", max: 32, lines: 1, gap: 18 },
    ],
    photo ? "bottom" : "middle",
  );
  if (photo) {
    const start = words[0]?.box.top ?? body.top;
    const place: Box = isWide
      ? { left: half, top: 0, width: format.width - half, height: format.height }
      : { left: 0, top: 0, width: format.width, height: start - 64 * unit };
    return {
      ...{ color: "red", frame },
      blocks: [picture(input, photo, { id: "photo", box: place }, "object-fit:cover"), ...words],
      motion: arrives("photo", isWide ? "translateX(100%)" : "translateY(-100%)"),
    };
  }

  const pose = emiliaAs(input, "trophy", { view: VIEW, tints: CUP });
  const scale = Math.min(tallest / (pose.ground - VIEW.top), (own.width * 1.5) / VIEW.width);
  const cast = steps.map(({ stands, left, width, height }) => {
    const half = (stands === "emilia" ? VIEW.width : 50) * scale * 0.5;
    const middle = left + width / 2 + (stands === "emilia" ? CUP_SIDE * scale : 0);
    const x = Math.min(Math.max(middle, half + 20 * unit), format.width - half - 20 * unit);
    const spot = { x, ground: stand - height, scale, edge: edgeOf(unit) };
    return stands === "emilia"
      ? flatAt("emilia", pose, spot)
      : flatAt(stands, friendAs(stands), { ...spot, scale: scale * 0.86 });
  });
  const emilia = cast.filter(({ id }) => id === "emilia");
  const friends = cast.filter(({ id }) => id !== "emilia");
  const stands = [{ x: across.left + across.width / 2, y: stand, reach: across.width * 0.515 }];
  const steady = {
    ...podium(frame, steps, stand),
    role: "mark" as const,
    solid: steps.map(({ left, width, height }) =>
      shareOf(format, { left, top: stand - height, width, height }),
    ),
  };
  return {
    ...{ color: "red", ground: "navy", frame },
    blocks: [
      pavement(frame, line, shade("navy")),
      shadows(frame, [{ ...steady, stands }], 0.55),
      steady,
      ...friends,
      ...emilia,
      ...words,
    ],
    motion: [
      flatSceneCss(input, "emilia", pose, 0.9),
      ...friends.map(({ id }, index) =>
        moves(id, "hops", "0%, 100% { transform: none; } 40% { transform: translateY(-14%); }", {
          ...{ at: 900 + index * 240, lasts: 600, turns: 5 },
        }),
      ),
    ].join("\n      "),
  };
}
