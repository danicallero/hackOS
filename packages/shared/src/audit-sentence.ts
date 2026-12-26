import {
  type AuditAbout,
  type AuditChange,
  type AuditFacts,
  type AuditRef,
  type AuditSlot,
  auditAbout,
  auditChanges,
  auditData,
  auditIds,
  auditRefKind,
  isAuditEdit,
  isPrivateValue,
} from "@hackos/shared/audit-about";
import {
  AUDIT_EVENTS,
  type AuditActionOf,
  type AuditArea,
  type AuditEntityType,
  RETIRED_AUDIT_EVENTS,
} from "@hackos/shared/audit-events";
import type { AuditField, AuditRefKind } from "@hackos/shared/audit-fields";

type RetiredType = keyof typeof RETIRED_AUDIT_EVENTS;
type Sentences = {
  [E in AuditEntityType]: Record<AuditActionOf<E>, string>;
} & {
  [E in RetiredType]: Record<(typeof RETIRED_AUDIT_EVENTS)[E]["actions"][number], string>;
};
type ActorKind = "system" | "token" | "device" | "anonymous" | "unknown";
type SomeSentences = Partial<Record<string, Partial<Record<string, string>>>>;

/** `locales/<language>/audit.json`. An action without its sentence does not fit this type. */
export interface AuditWords {
  said: Sentences;
  /** When whoever did it is the person it is about. */
  self: SomeSentences;
  /** When the value the sentence quotes was not recorded. */
  bare: SomeSentences;
  areas: Record<AuditArea, string>;
  /** The words that already name a slot when they come right before it. */
  nouns: Partial<Record<AuditSlot, string>>;
  one: Record<AuditSlot, string>;
  gone: { thing: string; person: string; named: string };
  actors: Record<ActorKind, string>;
  join: Record<
    | "changes"
    | "change"
    | "set"
    | "cleared"
    | "more"
    | "given"
    | "taken"
    | "denied"
    | "freed"
    | "same",
    string
  >;
  fields: Record<AuditField, string>;
  values: Record<string, string>;
  plain: {
    yes: string;
    no: string;
    empty: string;
    private: string /** For entries whose action no longer exists. */;
    other: string;
  };
}

/** `gone`: it was deleted, or the person left. `hidden`: the reader may not see its name. */
export interface AuditName {
  name: string | null;
  gone?: true;
  hidden?: true;
}
export type AuditNames = Record<string, AuditName>;
export const auditRefKey = (ref: AuditRef) => `${ref.kind}:${ref.id}`;

export interface AuditEntryFacts extends AuditFacts {
  actor_id: number | null;
  actor_kind?: string | null;
  source?: string | null;
  actor_name?: string | null;
  actor_surname?: string | null;
  actor_email?: string | null;
  about?: AuditAbout;
}

/** Everything that depends on the reader. */
export interface AuditReader {
  words: AuditWords;
  names: AuditNames;
  date: (iso: string) => string;
  number: (value: number) => string;
  list: (names: string[]) => string;
  capability: (key: string) => string;
  step: (key: string) => string;
}

export interface AuditPart {
  text: string;
  ref?: AuditRef;
}

export const auditSentenceText = (parts: readonly AuditPart[]) =>
  parts.map((part) => part.text).join("");

function lookUp(sentences: object, entityType: string, action: string): string | undefined {
  const actions = (sentences as SomeSentences)[entityType];
  return actions?.[action] ?? actions?.any;
}

export function auditArea(entityType: string): AuditArea | null {
  const known = { ...RETIRED_AUDIT_EVENTS, ...AUDIT_EVENTS } as Record<string, { area: AuditArea }>;
  return known[entityType]?.area ?? null;
}

export function auditEntityTypesIn(area: AuditArea): string[] {
  const types = [...Object.entries(AUDIT_EVENTS), ...Object.entries(RETIRED_AUDIT_EVENTS)];
  return [...new Set(types.filter(([, events]) => events.area === area).map(([type]) => type))];
}

const DELETION = /^(?:delete|deleted|soft_delete|manual_delete)$/;

const SENSITIVE_AREAS: ReadonlySet<AuditArea> = new Set(["exports", "privacy"]);
const SENSITIVE_TYPES: ReadonlySet<string> = new Set([
  "role",
  "role_grant_rule",
  "permission_group",
  "edition",
  "queue_reset",
  "statistics_scope_panel",
  "statistics_scope_role_access",
]);
const SENSITIVE_ACTION =
  /(?:^|[._])(?:deleted?|clear|primary_email_changed|attendee_role_set|superadmin)(?:$|_)/;

/** What is worth a second look: who may do what, data that left, things deleted, the edition. */
export function sensitiveAuditEvents(): { entityType: string; action: string }[] {
  return [AUDIT_EVENTS, RETIRED_AUDIT_EVENTS].flatMap((catalogue) =>
    Object.entries(catalogue as Record<string, { area: AuditArea; actions: readonly string[] }>)
      .flatMap(([entityType, { area, actions }]) =>
        actions.map((action) => ({ area, entityType, action })),
      )
      .filter(
        ({ area, entityType, action }) =>
          SENSITIVE_AREAS.has(area) ||
          SENSITIVE_TYPES.has(entityType) ||
          SENSITIVE_ACTION.test(action),
      )
      .map(({ entityType, action }) => ({ entityType, action })),
  );
}

/** Whether the words before a slot already say what it is: "del rol {role}". */
function isNamed(words: AuditWords, slot: AuditSlot, before: string): boolean {
  const nouns = words.nouns[slot];
  if (!nouns) return false;
  if (nouns === "*") return true;
  const last = before.trimEnd().split(/\s+/).at(-1)?.toLowerCase() ?? "";
  return nouns.split("|").includes(last);
}

function slotPart(
  row: AuditEntryFacts,
  reader: AuditReader,
  slot: AuditSlot,
  ref: AuditRef | undefined,
  named: boolean,
): AuditPart {
  const { words, names } = reader;
  const found = ref && names[auditRefKey(ref)];
  const one = named ? "" : words.one[slot];
  if (!ref || !found || found.hidden) return { text: one };
  const deletion = DELETION.test(row.action);
  if (found.name) {
    const text =
      found.gone && !deletion ? words.gone.named.replace("{name}", found.name) : found.name;
    return { text, ref };
  }
  if (slot === "person") return { text: words.gone.person };
  return { text: deletion ? one : [one, words.gone.thing].filter(Boolean).join(" ") };
}

export function auditActorPart(row: AuditEntryFacts, words: AuditWords): AuditPart {
  if (row.actor_id != null) {
    const name =
      [row.actor_name, row.actor_surname].filter(Boolean).join(" ").trim() || row.actor_email;
    return name
      ? { text: name, ref: { kind: "user", id: String(row.actor_id) } }
      : { text: words.gone.person };
  }
  const kind = row.actor_kind ?? "unknown";
  // Their entries lose the author when an account is removed (H54).
  if (kind === "user") return { text: words.gone.person };
  if (kind in words.actors) return { text: words.actors[kind as ActorKind] };
  return { text: row.source === "system" ? words.actors.system : words.actors.unknown };
}

/** The one value a sentence quotes. */
function quotedValue(row: AuditEntryFacts, words: AuditWords): string | null {
  const after = auditData(row.after);
  const before = auditData(row.before);
  const value =
    row.entity_type === "invite"
      ? (after.email ?? before.email)
      : (after.role ??
        after.decision ??
        after.active_decision_wave ??
        after.kind ??
        before.kind ??
        null);
  if (typeof value === "number") return String(value);
  if (typeof value !== "string" || isPrivateValue(value)) return null;
  return row.entity_type === "invite" ? value : (words.values[value] ?? null);
}

function chooseTemplate(
  row: AuditEntryFacts,
  words: AuditWords,
  about: AuditAbout,
  value: string | null,
) {
  const { entity_type: type, action } = row;
  if (row.actor_id != null && about.person?.id === String(row.actor_id)) {
    const self = lookUp(words.self, type, action);
    if (self) return self;
  }
  const said = lookUp(words.said, type, action);
  return said?.includes("{value}") && value === null
    ? (lookUp(words.bare, type, action) ?? said)
    : said;
}

function fill(template: string, part: (slot: string, before: string) => AuditPart): AuditPart[] {
  const parts: AuditPart[] = [];
  let before = "";
  for (const piece of template.split(/(\{\w+\})/)) {
    const slot = /^\{(\w+)\}$/.exec(piece)?.[1];
    const next = slot ? part(slot, before) : { text: piece };
    before = piece;
    const last = parts.at(-1);
    if (next.text === "") {
      if (last) last.text = last.text.trimEnd();
    } else parts.push({ ...next });
  }
  const [first] = parts;
  if (first && !first.ref) first.text = first.text.charAt(0).toUpperCase() + first.text.slice(1);
  return parts.filter((item) => item.text !== "");
}

const sideOf = (row: AuditEntryFacts) => ({ ...auditAbout(row), ...row.about });

/** One entry as a sentence; with several people when consecutive entries only differ in the person. */
export function auditSentence(
  row: AuditEntryFacts,
  reader: AuditReader,
  people: readonly AuditRef[] = [],
): AuditPart[] {
  const { words } = reader;
  const about = sideOf(row);
  const value = quotedValue(row, words);
  const template = chooseTemplate(row, words, about, value) ?? words.plain.other;
  return fill(template, (slot, before) => {
    if (slot === "actor") return auditActorPart(row, words);
    if (slot === "value") return { text: value ?? "" };
    if (slot === "person" && people.length > 1) return { text: joinPeople(row, reader, people) };
    const name = slot as AuditSlot;
    return slotPart(row, reader, name, about[name], isNamed(words, name, before));
  });
}

const NAMED_PEOPLE = 2;

function joinPeople(row: AuditEntryFacts, reader: AuditReader, people: readonly AuditRef[]) {
  const names = people.map((ref) => slotPart(row, reader, "person", ref, false).text);
  if (names.length <= NAMED_PEOPLE + 1) return reader.list(names);
  return reader.words.join.more
    .replace("{names}", names.slice(0, NAMED_PEOPLE).join(", "))
    .replace("{count}", String(names.length - NAMED_PEOPLE));
}

/** The same sentence without anybody in it, to choose an action by: "Añadió a una persona al rol". */
export function auditActionLabel(entityType: string, action: string, words: AuditWords): string {
  const template = lookUp(words.bare, entityType, action) ?? lookUp(words.said, entityType, action);
  if (!template) return "";
  const parts = fill(template.replace(/^\{actor\}\s*/, ""), (slot, before) => {
    if (slot === "actor" || slot === "value") return { text: "" };
    const name = slot as AuditSlot;
    return { text: isNamed(words, name, before) ? "" : words.one[name] };
  });
  return auditSentenceText(parts);
}

export function auditFieldLabel(change: AuditChange, reader: AuditReader): string {
  const { fields, values } = reader.words;
  if (change.type === "capability") return reader.capability(change.part ?? "");
  if (change.type === "step") return reader.step(change.part ?? "");
  const language = change.part && values[change.part];
  return language ? `${fields[change.field]} (${language})` : fields[change.field];
}

/** Null when the stored value is a code nobody would understand. */
export function auditValueText(
  value: unknown,
  change: Pick<AuditChange, "type">,
  reader: AuditReader,
): string | null {
  const { plain, values, gone } = reader.words;
  if (isPrivateValue(value)) return plain.private;
  if (value === null || value === undefined || value === "") return plain.empty;
  const kind = auditRefKind(change.type);
  if (kind) {
    const names = auditIds(value).map((id) => refName({ kind, id }, reader) ?? gone.thing);
    return names.length > 0 ? reader.list(names) : plain.empty;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return plain.empty;
    const items = value.map((item) => itemText(item, values));
    return items.includes(null) ? null : reader.list(items as string[]);
  }
  if (typeof value === "boolean") return value ? plain.yes : plain.no;
  if (typeof value === "number") return numberText(value, change.type, reader);
  if (typeof value !== "string") return null;
  if (change.type === "date") return reader.date(value) || null;
  if (change.type === "text" || change.type === "long") return value;
  return values[value] ?? null;
}

function itemText(item: unknown, values: Record<string, string>): string | null {
  if (typeof item === "number") return String(item);
  if (typeof item === "string") return isPrivateValue(item) ? null : (values[item] ?? item);
  const { name, label, question } = auditData(item);
  const text = name ?? label ?? question;
  return typeof text === "string" ? text : null;
}

function numberText(value: number, type: AuditChange["type"], reader: AuditReader): string {
  if (type === "seconds") {
    const minutes = Math.floor(value / 60);
    const seconds = value % 60;
    return (
      [minutes > 0 && `${reader.number(minutes)} min`, seconds > 0 && `${seconds} s`]
        .filter(Boolean)
        .join(" ") || "0 s"
    );
  }
  return type === "minutes" ? `${reader.number(value)} min` : reader.number(value);
}

function refName(ref: AuditRef, reader: AuditReader): string | null {
  const found = reader.names[auditRefKey(ref)];
  if (!found?.name) return ref.kind === "user" ? reader.words.gone.person : null;
  return found.gone ? reader.words.gone.named.replace("{name}", found.name) : found.name;
}

/** A sentence such as "aceptó la solicitud" already says it. */
const SAID_BY_ACTION: ReadonlySet<string> = new Set([
  "status",
  "submissionStatus",
  "decision",
  "decisionSentAt",
  "visibility",
  "published",
  "isPaused",
  "paused",
  "isCurrent",
  "hasPhoto",
  "badgeId",
  "position",
]);
const PLAIN_EDIT = /(?:^|[._])(?:update|updated|profile_update)$/;

const isSaid = (row: AuditFacts, change: AuditChange) =>
  SAID_BY_ACTION.has(change.field) && !PLAIN_EDIT.test(row.action);

/** The rows of "what changed": none when the sentence says it all. */
export function auditShownChanges(row: AuditFacts): AuditChange[] {
  const edit = isAuditEdit(row);
  return auditChanges(row).filter(
    (change) =>
      (!isSaid(row, change) || (edit && change.field === "status")) &&
      // Every row of an edition carries its key, always stored as private.
      !(change.field === "eventKey" && isPrivateValue(change.after ?? change.before)),
  );
}

/** Fixed notes that code wrote as a reason: nobody gave them and the sentence already says them. */
const WRITTEN_BY_CODE: ReadonlySet<string> = new Set([
  "Added back to challenge",
  "Super-admin reset of project, queue, and judging data",
  "application spot lost",
  "attendance_changed",
  "certificate_award_policy_changed",
  "certified_hours_reviewed",
  "internal decision (unsent)",
  "migrate Google Wallet resource type",
]);

/** The reason a person gave, if any. */
export const auditGivenReason = (reason: string | null) =>
  reason && !WRITTEN_BY_CODE.has(reason) ? reason : null;

/** It was saved with every value as it was. Private values look the same: their names tell. */
const isAuditUnchanged = (row: AuditFacts) =>
  isAuditEdit(row) && (row.changed_fields ?? []).length === 0 && isSameContent(row);

const isSameContent = (row: AuditFacts) =>
  JSON.stringify(auditData(row.before)) === JSON.stringify(auditData(row.after));

const NAMED_FIELDS = 3;
const SHORT_VALUE = 40;

/** "a, b, c y 2 más" */
function namesOf(labels: readonly string[], reader: AuditReader): string {
  const { join } = reader.words;
  if (labels.length <= NAMED_FIELDS) return reader.list([...labels]);
  return join.more
    .replace("{names}", labels.slice(0, NAMED_FIELDS).join(", "))
    .replace("{count}", String(labels.length - NAMED_FIELDS));
}

function permissionVerb({ before, after }: AuditChange) {
  if (after === "allow") return "given";
  if (before === "allow") return "taken";
  return after === "deny" ? "denied" : "freed";
}

/** "dio ver proyectos", "quitó escanear entradas": which way each permission went. */
function permissionSummary(changes: readonly AuditChange[], reader: AuditReader): string[] {
  return (["given", "taken", "denied", "freed"] as const).flatMap((verb) => {
    const labels = changes
      .filter((change) => permissionVerb(change) === verb)
      .map((change) => lowerFirst(auditFieldLabel(change, reader)));
    return labels.length > 0
      ? [reader.words.join[verb].replace("{names}", () => namesOf(labels, reader))]
      : [];
  });
}

/** The fields by name; for private ones it says so, never what they held. */
function labelSummary(changes: readonly AuditChange[], reader: AuditReader): string[] {
  const named = (hidden: boolean) => [
    ...new Set(
      changes
        .filter((change) => isPrivateValue(change.after) === hidden)
        .map((change) => lowerFirst(auditFieldLabel(change, reader))),
    ),
  ];
  const [visible, hidden] = [named(false), named(true)];
  return [
    ...(visible.length > 0 ? [namesOf(visible, reader)] : []),
    ...(hidden.length > 0 ? [`${namesOf(hidden, reader)} (${reader.words.plain.private})`] : []),
  ];
}

/** What an edit touched, to follow the sentence: ": lugar", ": cierre, de 11:00 a 12:00". */
export function auditChangeSummary(row: AuditFacts, reader: AuditReader): string {
  if (!isAuditEdit(row) && !(row.changed_fields ?? []).length) return "";
  const slots = new Set(Object.values(auditAbout(row)).map((ref) => ref.kind));
  const changes = auditChanges(row).filter((change) => {
    const kind = auditRefKind(change.type);
    const inSentence = kind !== null && !change.type.endsWith("[]") && slots.has(kind);
    return (
      !isSaid(row, change) && !inSentence && (isAuditEdit(row) || isPrivateValue(change.after))
    );
  });
  const { join, plain } = reader.words;
  // What differs was private and has no words of its own.
  if (changes.length === 0 && isAuditEdit(row) && isSameContent(row)) return plain.private;
  const permissions = changes.filter((change) => change.type === "capability");
  if (permissions.length > 0 && isAuditEdit(row)) {
    const others = changes.filter((change) => change.type !== "capability");
    return [...permissionSummary(permissions, reader), ...labelSummary(others, reader)].join("; ");
  }
  const [only] = changes;
  if (only && changes.length === 1 && !isPrivateValue(only.after)) {
    const label = lowerFirst(auditFieldLabel(only, reader));
    const [before, after] = [only.before, only.after].map((value) =>
      value === undefined || isPrivateValue(value) || Array.isArray(value)
        ? null
        : auditValueText(value, only, reader),
    );
    const isEmpty = (value: unknown) => value === null || value === "";
    const template = isEmpty(only.before)
      ? join.set
      : isEmpty(only.after)
        ? join.cleared
        : join.change;
    const short = before && after && before.length + after.length <= SHORT_VALUE * 2;
    return short
      ? template
          .replace("{field}", label)
          .replace("{before}", () => before)
          .replace("{after}", () => after)
      : label;
  }
  return labelSummary(changes, reader).join("; ");
}

/** "DNI" and "CV compartido" keep their capitals. */
const lowerFirst = (text: string) =>
  /^\p{Lu}(?!\p{Lu})/u.test(text) && !/^(?:GitHub|Wi-Fi)/.test(text)
    ? text.charAt(0).toLowerCase() + text.slice(1)
    : text;

/** The sentence of one entry with what it touched. */
export function auditFullSentence(
  row: AuditEntryFacts,
  reader: AuditReader,
  people: readonly AuditRef[] = [],
): AuditPart[] {
  const parts = auditSentence(row, reader, people);
  if (isAuditUnchanged(row)) return [...parts, { text: ` ${reader.words.join.same}` }];
  const summary = auditChangeSummary(row, reader);
  return summary ? [...parts, { text: `: ${summary}` }] : parts;
}

export type { AuditRefKind };
