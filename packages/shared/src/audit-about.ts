import {
  AUDIT_FIELDS,
  type AuditField,
  type AuditFieldType,
  type AuditRefKind,
} from "@hackos/shared/audit-fields";

/** The parts of an audit entry that say what it is about (H53). */
export interface AuditFacts {
  entity_type: string;
  entity_id: string;
  action: string;
  before: unknown;
  after: unknown;
  changed_fields?: string[] | null;
  subject_user_id?: number | null;
  /** The several people or things it is about, when only the database knows them. */
  things?: AuditRef[];
}

export interface AuditRef {
  kind: AuditRefKind;
  id: string;
}

export const AUDIT_SLOTS = [
  "person",
  "role",
  "room",
  "queue",
  "challenge",
  "project",
  "company",
  "application",
  "edition",
  "activity",
  "question",
  "thing",
] as const;
export type AuditSlot = (typeof AUDIT_SLOTS)[number];
export type AuditAbout = Partial<Record<AuditSlot, AuditRef>>;

export type AuditData = Record<string, unknown>;

export function auditData(value: unknown): AuditData {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as AuditData)
    : {};
}

/** Older payloads store column names; both spellings are one field. */
export const auditFieldName = (key: string) =>
  key.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());

/** What the entity id itself names. */
const OWN_REF: Record<string, readonly [AuditSlot, AuditRefKind]> = {
  user: ["person", "user"],
  user_public_profile: ["person", "user"],
  mentor_profile: ["person", "user"],
  github_account: ["person", "user"],
  helper_profile: ["person", "user"],
  accreditation: ["person", "user"],
  badge: ["person", "user"],
  presence: ["person", "user"],
  certificate_approval: ["person", "user"],
  activity: ["person", "user"],
  meal: ["person", "user"],
  onboarding_step_state: ["person", "user"],
  role: ["role", "role"],
  room: ["room", "room"],
  queue_group: ["queue", "queue"],
  challenge: ["challenge", "challenge"],
  challenge_winner: ["challenge", "challenge"],
  challenge_winner_publication: ["challenge", "challenge"],
  project: ["project", "project"],
  project_github_link: ["project", "project"],
  repo: ["project", "project"],
  enterprise: ["company", "company"],
  application: ["application", "application"],
  application_field_export: ["application", "application"],
  application_late_grant: ["application", "application"],
  edition: ["edition", "edition"],
  schedule: ["activity", "schedule"],
  schedule_owner: ["activity", "schedule"],
  meal_plan_export: ["activity", "activity"],
  announcement: ["thing", "announcement"],
  certificate_type: ["thing", "certificateType"],
  help_topic: ["thing", "topic"],
  sponsor_activity: ["thing", "talk"],
  campaign_delivery: ["thing", "campaignDelivery"],
  campaign: ["thing", "campaign"],
  campaign_piece: ["thing", "campaignPiece"],
  university: ["thing", "university"],
  university_degree: ["thing", "degree"],
  food_intolerance: ["thing", "intolerance"],
  form_library: ["thing", "library"],
};

/** Their ids are not numbers. */
const TEXT_ID_KINDS: ReadonlySet<AuditRefKind> = new Set(["edition", "library"]);

/** What the ids of a list are when an entry is about several things at once. */
const LISTED_KIND: Record<string, AuditRefKind> = {
  help_topic: "topic",
  university: "university",
  university_degree: "degree",
  form_library: "answer",
  schedule: "schedule",
};

export const auditOwnSlot = (entityType: string) => OWN_REF[entityType]?.[0];

/** The entity types whose id names a thing of this kind, for a search by name. */
export const auditEntityTypesOf = (kind: AuditRefKind) =>
  Object.keys(OWN_REF).filter((type) => OWN_REF[type]?.[1] === kind);

const PAYLOAD_REFS: readonly (readonly [AuditSlot, AuditRefKind, readonly string[]])[] = [
  ["person", "user", ["userId", "subjectUserId"]],
  ["role", "role", ["roleId"]],
  ["room", "room", ["roomId"]],
  ["queue", "queue", ["queueGroupId"]],
  ["challenge", "challenge", ["challengeId"]],
  ["project", "project", ["repoId", "projectId"]],
  ["company", "company", ["enterpriseId"]],
  ["application", "application", ["applicationId"]],
  ["activity", "activity", ["activityId"]],
  ["thing", "campaignPiece", ["pieceId"]],
  ["thing", "campaign", ["campaignId"]],
];

function byFieldName(value: unknown): AuditData {
  return Object.fromEntries(
    Object.entries(auditData(value)).map(([key, item]) => [auditFieldName(key), item]),
  );
}

function payloadId(facts: readonly AuditData[], names: readonly string[]): string | null {
  for (const data of facts) {
    for (const name of names) {
      const id = data[name];
      if (typeof id === "number" || (typeof id === "string" && /^\d+$/.test(id))) return String(id);
    }
  }
  return null;
}

/** Read from the entry alone; the server adds what only the database knows (a turn's project). */
export function auditAbout(row: AuditFacts): AuditAbout {
  const about: AuditAbout = {};
  const facts = [byFieldName(row.after), byFieldName(row.before)];
  if (row.subject_user_id != null) about.person = { kind: "user", id: String(row.subject_user_id) };
  for (const [slot, kind, names] of PAYLOAD_REFS) {
    const id = payloadId(facts, names);
    if (id !== null && !(slot === "person" && about.person)) about[slot] = { kind, id };
  }
  const field = facts[0]?.fieldKey;
  if (row.entity_type === "project" && typeof field === "string" && !isPrivateValue(field))
    about.question = { kind: "question", id: field };
  const own = OWN_REF[row.entity_type];
  if (!own) return about;
  // Two ids in one: a form and a person, an activity and whoever runs it.
  const ownId = TEXT_ID_KINDS.has(own[1]) ? row.entity_id : (row.entity_id.split(":")[0] ?? "");
  if (TEXT_ID_KINDS.has(own[1]) || /^\d+$/.test(ownId)) about[own[0]] = { kind: own[1], id: ownId };
  return about;
}

/** What several things became: the answer they were merged into. */
export function auditMergeTarget(row: AuditFacts): AuditRef | null {
  const [id] = auditIds(auditData(auditData(row.after).merge).targetId);
  return row.entity_type === "form_library" && id ? { kind: "answer", id } : null;
}

/** The several things an entry is about: the names it recorded, or the ids to look up. */
export function auditThings(row: AuditFacts): (AuditRef | string)[] {
  if (row.things) return row.things;
  const kind = LISTED_KIND[row.entity_type];
  if (!kind) return [];
  const after = byFieldName(row.after);
  const recorded = [byFieldName(row.before).names, after.names, after.name].find(
    (value) => value !== undefined && !isPrivateValue(value),
  );
  if (Array.isArray(recorded)) {
    const names = recorded.filter((name) => typeof name === "string" && !isPrivateValue(name));
    if (names.length > 0) return names as string[];
  }
  if (row.action === "propose" && typeof recorded === "string") return [recorded];
  const merge = auditData(after.merge);
  const lists = [after.ids, after.mergedIds, after.deleteIds, after.renames, merge.sourceIds];
  const own = row.action === "propose" ? [after.id] : [];
  const ids = [...lists, ...own].flatMap((list) => (list == null ? [] : auditIds(list)));
  return [...new Set(ids)].map((id) => ({ kind, id }));
}

export interface AuditChange {
  /** Unique in the entry: `title`, `title.gl`, `capabilities.audit:read`. */
  key: string;
  field: AuditField;
  type: AuditFieldType | "capability" | "step";
  /** The language of a translation, the capability or the step. */
  part?: string;
  /** `undefined` when that side was not recorded. */
  before: unknown;
  after: unknown;
}

export const PRIVATE_VALUE = "[private]";
export const isPrivateValue = (value: unknown) => value === PRIVATE_VALUE;

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (typeof value !== "object" || value === null) return JSON.stringify(value) ?? "";
  const data = value as AuditData;
  return `{${Object.keys(data)
    .sort((left, right) => left.localeCompare(right))
    .map((key) => `${key}:${stable(data[key])}`)
    .join(",")}}`;
}

type Side = Map<string, Omit<AuditChange, "before" | "after"> & { value: unknown }>;

const isField = (name: string): name is AuditField => Object.hasOwn(AUDIT_FIELDS, name);

function addTranslations(side: Side, field: string, value: unknown) {
  if (!isField(field)) return;
  for (const [language, text] of Object.entries(auditData(value)))
    side.set(`${field}.${language}`, {
      key: `${field}.${language}`,
      field,
      type: AUDIT_FIELDS[field],
      part: language,
      value: text,
    });
}

/** Lists of `{ capability, state }` and `{ step, status }` compare by name, not by place. */
function addStates(side: Side, field: "capabilities" | "steps", value: unknown) {
  const [name, state] = field === "steps" ? ["step", "status"] : ["capability", "state"];
  for (const item of Array.isArray(value) ? value.map(auditData) : []) {
    if (typeof item[name] !== "string") continue;
    side.set(`${field}.${item[name]}`, {
      key: `${field}.${item[name]}`,
      field,
      type: field === "steps" ? "step" : "capability",
      part: item[name],
      value: item[state],
    });
  }
}

/** Entries from before the pairs were a list hold "Team: Organizer, Companies: Sponsor". */
function pairsOf(value: unknown): unknown {
  if (value === null) return [];
  if (typeof value !== "string" || isPrivateValue(value)) return value;
  return value.split(/, (?=[^,]*: )/).map((pair) => {
    const [hackosRole, ...discordRole] = pair.split(": ");
    return { hackosRole, discordRole: discordRole.join(": ") };
  });
}

function readSide(value: unknown): Side {
  const side: Side = new Map();
  for (const [field, item] of Object.entries(byFieldName(value))) {
    if (field === "translations") {
      for (const [language, texts] of Object.entries(auditData(item)))
        for (const [name, text] of Object.entries(auditData(texts)))
          addTranslations(side, name, { [language]: text });
    } else if (/I18n$/.test(field)) addTranslations(side, field.replace(/I18n$/, ""), item);
    else if (field === "capabilities" || field === "steps") addStates(side, field, item);
    else if (isField(field)) {
      const type = AUDIT_FIELDS[field];
      // Old entries kept how many hours there were, which says nothing about which.
      if (type === "periods" && !Array.isArray(item)) continue;
      side.set(field, { key: field, field, type, value: type === "pairs" ? pairsOf(item) : item });
    }
  }
  return side;
}

const isBlank = (value: unknown) =>
  value == null || value === "" || (Array.isArray(value) && value.length === 0);

/** The ids behind a value: 4, "4", [4, 5] or [{ id: 4 }]. */
export function auditIds(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).flatMap((item) => {
    const id = typeof item === "object" && item !== null ? (item as { id?: unknown }).id : item;
    return typeof id === "number" || typeof id === "string" ? [String(id)] : [];
  });
}

export function auditRefKind(type: AuditChange["type"]): AuditRefKind | null {
  const kind = type.replace("[]", "");
  return NOT_REFS.has(kind) ? null : (kind as AuditRefKind);
}
const NOT_REFS: ReadonlySet<string> = new Set([
  "text",
  "long",
  "private",
  "bool",
  "number",
  "minutes",
  "seconds",
  "date",
  "enum",
  "list",
  "capabilities",
  "capability",
  "steps",
  "step",
  "periods",
  "pairs",
]);

/** The other side of an edit, when the entry has both. */
export const isAuditEdit = (row: AuditFacts) =>
  Object.keys(auditData(row.before)).length > 0 && Object.keys(auditData(row.after)).length > 0;

/** A permission that one side leaves out was inherited there, so taking it away is a change too. */
function fillInherited(...sides: [ReturnType<typeof readSide>, ReturnType<typeof readSide>]) {
  const listed = new Map(
    sides.flatMap((side) => [...side].filter(([, { type }]) => type === "capability")),
  );
  for (const side of sides)
    for (const [key, entry] of listed)
      if (!side.has(key)) side.set(key, { ...entry, value: "inherit" });
}

/**
 * What the entry recorded, field by field: only what differs in an edit, everything in a creation or
 * a deletion. Fields without words are left to the technical details.
 */
export function auditChanges(row: AuditFacts): AuditChange[] {
  const edit = isAuditEdit(row);
  const before = readSide(row.before);
  const after = readSide(row.after);
  const listsAll = [row.before, row.after].every((side) => "capabilities" in auditData(side));
  if (listsAll) fillInherited(before, after);
  const about = auditAbout(row);
  const changes: AuditChange[] = [];
  // An edit may keep the whole record before it and only the new values after it.
  for (const [key, { value, ...entry }] of edit || after.size > 0 ? after : before) {
    const old = edit ? before.get(key)?.value : undefined;
    const known = edit && before.has(key);
    if (known ? stable(old) === stable(value) : isBlank(value)) continue;
    if (known && isBlank(old) && isBlank(value)) continue;
    const kind = auditRefKind(entry.type);
    // The sentence already names it.
    if (!known && kind && !entry.type.endsWith("[]")) {
      const [id] = auditIds(value);
      if (Object.values(about).some((ref) => ref.kind === kind && ref.id === id)) continue;
    }
    // The first language repeats the plain text.
    if (entry.part && entry.type !== "capability" && entry.type !== "step") {
      const plain = after.get(entry.field);
      if (plain && plain.key !== key && stable(plain.value) === stable(value)) continue;
    }
    const isDeletion = !edit && after.size === 0;
    changes.push({
      ...entry,
      before: isDeletion ? value : old,
      after: isDeletion ? undefined : value,
    });
  }
  const shown = new Set(changes.map((change) => change.field as string));
  // Private content leaves only the name of the field.
  for (const name of new Set((row.changed_fields ?? []).map(auditFieldName))) {
    const field = name.replace(/I18n$/, "");
    if (!edit && (before.size > 0 || after.size > 0) && !isListed(row, name)) continue;
    if (!isField(field) || shown.has(field) || AUDIT_FIELDS[field] === "periods") continue;
    const sides = [before.get(field), after.get(field)].filter((side) => side !== undefined);
    if (!sides.every((side) => isPrivateValue(side.value))) continue;
    if (field === "capabilities" || field === "steps") continue;
    shown.add(field);
    changes.push({
      key: field,
      field,
      type: AUDIT_FIELDS[field],
      before: PRIVATE_VALUE,
      after: PRIVATE_VALUE,
    });
  }
  return changes;
}

/** Entries that store a list of field names on purpose, instead of the values. */
function isListed(row: AuditFacts, field: string): boolean {
  const after = byFieldName(row.after);
  return [after.changedFields, after.fields].some(
    (list) => Array.isArray(list) && list.some((name) => auditFieldName(String(name)) === field),
  );
}

/** Everything the entry names, for one lookup per kind. */
export function auditRefs(row: AuditFacts): AuditRef[] {
  const target = auditMergeTarget(row);
  return [
    ...Object.values(auditAbout(row)),
    ...auditThings(row).filter((thing) => typeof thing !== "string"),
    ...(target ? [target] : []),
    ...auditChanges(row).flatMap((change) => {
      const kind = auditRefKind(change.type);
      if (!kind) return [];
      return [...auditIds(change.before), ...auditIds(change.after)]
        .filter((id) => !isPrivateValue(id))
        .map((id) => ({ kind, id }));
    }),
  ];
}

/** The things whose page shows their own history, and what their entries are stored under. */
export const AUDIT_HISTORIES = {
  role: ["role"],
  room: ["room"],
  queue: ["queue_group"],
  project: ["project", "project_github_link", "repo"],
  application: ["application", "application_field_export", "application_late_grant"],
  response: ["application_response"],
  settings: [
    "event_config",
    "discord_settings",
    "brand_colors",
    "brand_file",
    "edition",
    "queue_settings",
    "notification_automation_settings",
    "live_activity_settings",
    "event_email_reminder",
    "wallet_settings",
    "wallet_artwork",
  ],
} as const satisfies Record<string, readonly string[]>;
export type AuditHistoryKind = keyof typeof AUDIT_HISTORIES;
