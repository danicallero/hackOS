import {
  CAMPAIGN_DESIGN_TEMPLATE,
  type CampaignDesign,
  campaignDesignInputs,
} from "@hackos/shared/campaign-design";
import {
  CAMPAIGN_FIELD_MAX_LENGTH,
  type CampaignFormatId,
  type CampaignPublicFact,
} from "@hackos/shared/campaign-render";

/**
 * #1420: what each campaign template takes, without how it draws it. The render app adds the
 * composition to these same entries, so the API can check a piece without Chrome, HyperFrames
 * or the templates' HTML, and both sides always agree (docs/features/campaign-render.md § Templates).
 */
export interface CampaignTemplateCompanies {
  kinds: readonly ("sponsor" | "collaborator")[];
  /**
   * The images they fill, in order. The ones that are also in `requiredImages` or `optionalImages`
   * can be uploaded to the campaign instead.
   */
  images: readonly string[];
  /** Whether it takes all the visible ones until its author chooses, or waits for the choice. */
  byDefault: "all" | "none";
  notIn?: readonly CampaignFormatId[];
  /** The text that says the name of the one company, so choosing it writes it. */
  nameField?: string;
  /** The field hackOS fills with the level of each one (H45), in their order: «1,2,2,3». */
  levelsField?: string;
}

export interface CampaignTemplateSpec {
  id: string;
  /** Raise it whenever the output changes, so a stored result can be reproduced. */
  version: number;
  requiredFields: readonly string[];
  optionalFields: readonly string[];
  /** Images the request must or can bring; none when left out. */
  requiredImages?: readonly string[];
  optionalImages?: readonly string[];
  /** The images it can take from the logos of Empresas (#2207). */
  companies?: CampaignTemplateCompanies;
  /** Tighter than the request's 500 characters where the layout only fits so much text. */
  fieldMaxLength?: Readonly<Record<string, number>>;
  /** Fields that choose between set values instead of showing words. */
  fieldValues?: Readonly<Record<string, readonly string[]>>;
  /** Fields that are a whole number from 1 to this, written in digits. */
  fieldMaxNumber?: Readonly<Record<string, number>>;
  /**
   * What the piece tells the public just by existing (H60). The request has to say whether
   * it is public already (`confirmedPublic` or `notPublicYet`), or there is no render.
   */
  reveals?: readonly CampaignPublicFact[];
  /** The same, only when the request fills the field. */
  fieldReveals?: Readonly<Record<string, CampaignPublicFact>>;
}

const numbered = (name: string, count: number) =>
  Array.from({ length: count }, (_, index) => `${name}${index + 1}`);

export const CAMPAIGN_TEMPLATES = {
  announcement: {
    id: "announcement",
    version: 8,
    companies: {
      kinds: ["collaborator"],
      images: numbered("collaborator", 12),
      byDefault: "all",
      notIn: ["link-preview"],
    },
    requiredFields: ["headline"],
    optionalFields: [
      "edition",
      "lead",
      "place",
      "dates",
      "people",
      "duration",
      "infoLabel",
      "cta",
      "qr",
      "stamp",
      "organizer",
      "partners",
    ],
    optionalImages: ["badge"],
    fieldMaxLength: {
      headline: 40,
      edition: 20,
      lead: 120,
      place: 36,
      dates: 28,
      people: 20,
      duration: 20,
      infoLabel: 24,
      cta: 24,
      // A link: longer ones still encode, but get too dense to scan from across a room.
      qr: 120,
      stamp: 24,
      organizer: 16,
      partners: 16,
    },
  },
  "brand-sheet": {
    id: "brand-sheet",
    version: 4,
    requiredFields: [],
    optionalFields: [],
  },
  notice: {
    id: "notice",
    version: 5,
    requiredFields: ["headline", "level"],
    optionalFields: ["label", "detail", "place", "time", "infoLabel", "cta", "qr"],
    fieldMaxLength: {
      headline: 48,
      label: 24,
      detail: 100,
      place: 32,
      time: 24,
      infoLabel: 24,
      cta: 24,
      qr: 120,
    },
    fieldValues: { level: ["info", "change", "urgent"] },
  },
  /** #1420: laid out by whoever makes the piece. What it takes depends on its own layers. */
  design: {
    id: CAMPAIGN_DESIGN_TEMPLATE,
    version: 1,
    requiredFields: [],
    optionalFields: [],
  },
  sample: {
    id: "sample",
    version: 1,
    requiredFields: ["title"],
    optionalFields: ["subtitle"],
  },
  sponsor: {
    id: "sponsor",
    version: 4,
    requiredFields: ["headline", "sponsor"],
    optionalFields: ["package", "lead", "edition", "logoSurface"],
    requiredImages: ["logo"],
    companies: {
      kinds: ["sponsor", "collaborator"],
      images: ["logo"],
      byDefault: "none",
      nameField: "sponsor",
    },
    fieldMaxLength: {
      headline: 40,
      sponsor: 40,
      package: 12,
      lead: 140,
      edition: 14,
    },
    fieldValues: { logoSurface: ["light", "dark"] },
  },
  sponsors: {
    id: "sponsors",
    version: 4,
    requiredFields: ["headline"],
    optionalFields: ["lead", "edition", "infoLabel", "cta", "logoSurface"],
    requiredImages: ["logo1", "logo2"],
    companies: {
      kinds: ["sponsor"],
      images: numbered("logo", 12),
      byDefault: "all",
      levelsField: "levels",
    },
    optionalImages: [
      "logo3",
      "logo4",
      "logo5",
      "logo6",
      "logo7",
      "logo8",
      "logo9",
      "logo10",
      "logo11",
      "logo12",
    ],
    fieldMaxLength: {
      headline: 40,
      lead: 100,
      edition: 14,
      infoLabel: 24,
      cta: 24,
    },
    fieldValues: { logoSurface: ["light", "dark"] },
  },
  winners: {
    id: "winners",
    version: 3,
    requiredFields: ["prize", "project"],
    optionalFields: ["position", "team", "members", "sponsorLabel", "sponsor", "edition"],
    optionalImages: ["project"],
    fieldMaxLength: {
      prize: 40,
      project: 40,
      team: 40,
      members: 120,
      sponsorLabel: 20,
      sponsor: 32,
      edition: 14,
    },
    fieldValues: { position: ["1", "2", "3"] },
    reveals: ["winners"],
    fieldReveals: { members: "member-names" },
  },
  activity: {
    id: "activity",
    version: 3,
    requiredFields: ["title", "day", "time", "place"],
    optionalFields: ["kind", "speaker", "role", "lead", "edition", "infoLabel", "cta"],
    optionalImages: ["photo"],
    fieldMaxLength: {
      title: 60,
      day: 18,
      time: 13,
      place: 32,
      kind: 20,
      speaker: 36,
      role: 48,
      lead: 110,
      edition: 14,
      infoLabel: 24,
      cta: 24,
    },
  },
  meal: {
    id: "meal",
    version: 3,
    requiredFields: ["headline", "day", "time", "dish1"],
    optionalFields: [
      "place",
      "dish1Drawing",
      "dish2",
      "dish2Drawing",
      "dish3",
      "dish3Drawing",
      "edition",
    ],
    fieldMaxLength: {
      headline: 32,
      day: 18,
      time: 13,
      place: 32,
      dish1: 32,
      dish2: 32,
      dish3: 32,
      edition: 14,
    },
    fieldValues: {
      dish1Drawing: ["burger", "tortilla", "churros"],
      dish2Drawing: ["burger", "tortilla", "churros"],
      dish3Drawing: ["burger", "tortilla", "churros"],
    },
  },
  countdown: {
    id: "countdown",
    version: 3,
    requiredFields: ["number", "after"],
    optionalFields: ["before", "date", "place", "edition", "infoLabel", "cta"],
    fieldMaxLength: {
      before: 16,
      after: 16,
      date: 28,
      place: 36,
      edition: 14,
      infoLabel: 24,
      cta: 24,
    },
    fieldMaxNumber: { number: 999 },
  },
  schedule: {
    id: "schedule",
    version: 2,
    requiredFields: ["day", "activity1", "activity1Time"],
    optionalFields: [
      "activity1Place",
      "activity2",
      "activity2Time",
      "activity2Place",
      "activity3",
      "activity3Time",
      "activity3Place",
      "activity4",
      "activity4Time",
      "activity4Place",
      "activity5",
      "activity5Time",
      "activity5Place",
      "activity6",
      "activity6Time",
      "activity6Place",
      "edition",
      "infoLabel",
      "cta",
    ],
    fieldMaxLength: {
      day: 24,
      activity1: 60,
      activity1Time: 5,
      activity1Place: 40,
      activity2: 60,
      activity2Time: 5,
      activity2Place: 40,
      activity3: 60,
      activity3Time: 5,
      activity3Place: 40,
      activity4: 60,
      activity4Time: 5,
      activity4Place: 40,
      activity5: 60,
      activity5Time: 5,
      activity5Place: 40,
      activity6: 60,
      activity6Time: 5,
      activity6Place: 40,
      edition: 14,
      infoLabel: 24,
      cta: 24,
    },
  },
  information: {
    id: "information",
    version: 5,
    requiredFields: ["headline", "item1", "item2"],
    optionalFields: [
      "lead",
      "item3",
      "item4",
      "item5",
      "item6",
      "item1Detail",
      "item2Detail",
      "item3Detail",
      "item4Detail",
      "item5Detail",
      "item6Detail",
      "item1Figure",
      "item2Figure",
      "item3Figure",
      "item4Figure",
      "item5Figure",
      "item6Figure",
      "illustration",
      "edition",
      "infoLabel",
      "cta",
      "qr",
    ],
    optionalImages: ["photo"],
    fieldMaxLength: {
      headline: 40,
      lead: 100,
      item1: 28,
      item2: 28,
      item3: 28,
      item4: 28,
      item5: 28,
      item6: 28,
      item1Detail: 50,
      item2Detail: 50,
      item3Detail: 50,
      item4Detail: 50,
      item5Detail: 50,
      item6Detail: 50,
      item1Figure: 7,
      item2Figure: 7,
      item3Figure: 7,
      item4Figure: 7,
      item5Figure: 7,
      item6Figure: 7,
      edition: 14,
      infoLabel: 24,
      cta: 24,
      qr: 80,
    },
    fieldValues: {
      illustration: ["lighthouse", "compass", "crab", "shrimp", "seagull", "bus"],
    },
  },
  "places-left": {
    id: "places-left",
    version: 3,
    requiredFields: ["count"],
    optionalFields: ["status", "before", "after", "dates", "place", "cta", "qr"],
    optionalImages: ["photo"],
    fieldMaxLength: {
      status: 32,
      before: 20,
      after: 24,
      dates: 28,
      place: 48,
      cta: 24,
      qr: 120,
    },
    fieldMaxNumber: { count: 9999 },
  },
  call: {
    id: "call",
    version: 1,
    requiredFields: ["headline"],
    optionalFields: [
      "lead",
      "fact1",
      "fact1Label",
      "fact2",
      "fact2Label",
      "fact3",
      "fact3Label",
      "edition",
      "infoLabel",
      "cta",
    ],
    fieldMaxLength: {
      headline: 40,
      lead: 100,
      fact1: 8,
      fact1Label: 20,
      fact2: 8,
      fact2Label: 20,
      fact3: 8,
      fact3Label: 20,
      edition: 14,
      infoLabel: 24,
      cta: 24,
    },
  },
  greeting: {
    id: "greeting",
    version: 1,
    requiredFields: ["headline"],
    optionalFields: ["drawing", "lead", "edition"],
    fieldMaxLength: { headline: 40, lead: 100, edition: 14 },
    fieldValues: {
      drawing: ["newYear", "party", "gift", "favourite", "hello", "goodbye", "ship"],
    },
  },
  mosaic: {
    id: "mosaic",
    version: 1,
    requiredFields: [],
    optionalFields: ["headline"],
    fieldMaxLength: { headline: 40 },
  },
  photo: {
    id: "photo",
    version: 1,
    requiredFields: ["headline"],
    optionalFields: ["lead", "color", "edition", "infoLabel", "cta"],
    requiredImages: ["photo"],
    fieldMaxLength: { headline: 60, lead: 120, edition: 14, infoLabel: 24, cta: 24 },
    fieldValues: { color: ["navy", "red", "yellow", "sky"] },
  },
  statistics: {
    id: "statistics",
    version: 1,
    requiredFields: ["headline", "bar1", "bar1Value", "bar2", "bar2Value"],
    optionalFields: [
      "lead",
      "bar3",
      "bar3Value",
      "bar4",
      "bar4Value",
      "bar5",
      "bar5Value",
      "bar6",
      "bar6Value",
      "bar7",
      "bar7Value",
      "bar8",
      "bar8Value",
      "unit",
      "edition",
    ],
    fieldMaxLength: {
      headline: 40,
      lead: 100,
      bar1: 28,
      bar2: 28,
      bar3: 28,
      bar4: 28,
      bar5: 28,
      bar6: 28,
      bar7: 28,
      bar8: 28,
      unit: 4,
      edition: 14,
    },
    fieldMaxNumber: {
      bar1Value: 99999,
      bar2Value: 99999,
      bar3Value: 99999,
      bar4Value: 99999,
      bar5Value: 99999,
      bar6Value: 99999,
      bar7Value: 99999,
      bar8Value: 99999,
    },
  },
} as const satisfies Record<string, CampaignTemplateSpec>;

export type CampaignTemplateId = keyof typeof CAMPAIGN_TEMPLATES;

export function campaignTemplate(id: string): CampaignTemplateSpec | null {
  return Object.hasOwn(CAMPAIGN_TEMPLATES, id)
    ? CAMPAIGN_TEMPLATES[id as CampaignTemplateId]
    : null;
}

/**
 * The template of one piece. `isDraft` takes a design with texts or images still to fill, to look
 * at it while it is made.
 */
export function campaignPieceTemplate(
  id: string,
  design: CampaignDesign | null | undefined,
  { isDraft = false } = {},
): CampaignTemplateSpec | null {
  const template = campaignTemplate(id);
  if (!template || !design || id !== CAMPAIGN_DESIGN_TEMPLATE) return template;
  return { ...template, ...campaignDesignInputs(design, isDraft) };
}

export interface CampaignInputProblem {
  name: string;
  reason: "unknown" | "missing" | "too_long" | "not_allowed" | "not_number";
  /** With `too_long` and `not_number`. */
  max?: number;
  /** With `not_allowed`. */
  allowed?: readonly string[];
}

const named = (names: readonly string[], reason: "unknown" | "missing"): CampaignInputProblem[] =>
  names.map((name) => ({ name, reason }));

const isWholeNumber = (value: string, highest: number) =>
  /^[1-9]\d*$/.test(value) && Number(value) <= highest;

function textProblem(
  { fieldMaxLength, fieldValues, fieldMaxNumber }: CampaignTemplateSpec,
  name: string,
  value: string,
): CampaignInputProblem | null {
  const max = fieldMaxLength?.[name] ?? CAMPAIGN_FIELD_MAX_LENGTH;
  if (value.length > max) return { name, reason: "too_long", max };
  const highest = fieldMaxNumber?.[name];
  if (highest !== undefined && !isWholeNumber(value, highest)) {
    return { name, reason: "not_number", max: highest };
  }
  const allowed = fieldValues?.[name];
  return allowed && !allowed.includes(value) ? { name, reason: "not_allowed", allowed } : null;
}

/** Everything a template would refuse in the texts of a piece; empty when it can draw them. */
export function campaignFieldProblems(
  template: CampaignTemplateSpec,
  fields: Readonly<Record<string, string>>,
): CampaignInputProblem[] {
  const { requiredFields, optionalFields, companies } = template;
  const isKnown = (name: string) =>
    requiredFields.includes(name) ||
    optionalFields.includes(name) ||
    name === companies?.levelsField;
  const names = Object.keys(fields);
  return [
    ...named(
      names.filter((name) => !isKnown(name)),
      "unknown",
    ),
    ...named(
      requiredFields.filter((name) => !fields[name]?.trim()),
      "missing",
    ),
    ...names
      .filter(isKnown)
      .map((name) => textProblem(template, name, fields[name] ?? ""))
      .filter((problem) => problem !== null),
  ];
}

/** The images that take the logos of companies, in the order they are drawn. */
export const campaignCompanyImages = ({ companies }: CampaignTemplateSpec): readonly string[] =>
  companies?.images ?? [];

/**
 * #2207: whether a piece takes its logos from Empresas. Not when its template has no place for
 * them, its author uploaded the logos, or has still to choose.
 */
export function takesCampaignCompanies(
  { companies: place }: CampaignTemplateSpec,
  { companies: chosen, images }: { companies?: readonly number[]; images: object },
): boolean {
  const isUploaded = place?.images.some((name) => Object.hasOwn(images, name));
  return place !== undefined && !isUploaded && (place.byDefault === "all" || chosen !== undefined);
}

/**
 * Of the companies given, in their order, the ones that piece draws. A hidden one (H45) only when
 * its author chose it.
 */
export const chosenCampaignCompanies = <
  Company extends {
    enterpriseId: number;
    kind: "sponsor" | "collaborator";
    isPublic: boolean;
  },
>(
  { companies: place }: CampaignTemplateSpec,
  chosen: readonly number[] | undefined,
  companies: readonly Company[],
): Company[] =>
  companies.filter(
    ({ enterpriseId, kind, isPublic }) =>
      place?.kinds.includes(kind) && (chosen?.includes(enterpriseId) ?? isPublic),
  );

export function campaignImageProblems(
  { requiredImages = [], optionalImages = [] }: CampaignTemplateSpec,
  names: readonly string[],
): CampaignInputProblem[] {
  const known = [...requiredImages, ...optionalImages];
  return [
    ...named(
      names.filter((name) => !known.includes(name)),
      "unknown",
    ),
    ...named(
      requiredImages.filter((name) => !names.includes(name)),
      "missing",
    ),
  ];
}

/** What a piece with these texts tells the public before its time, unless it is public already. */
export function campaignRevealedFacts(
  { reveals = [], fieldReveals = {} }: CampaignTemplateSpec,
  fields: Readonly<Record<string, string>>,
): CampaignPublicFact[] {
  const byFields = Object.entries(fieldReveals)
    .filter(([name]) => fields[name]?.trim())
    .map(([, fact]) => fact);
  return [...new Set([...reveals, ...byFields])];
}
