import { AUDIT_SLOTS, type AuditFacts, auditChanges, auditRefs } from "@hackos/shared/audit-about";
import { AUDIT_AREAS, AUDIT_EVENTS, RETIRED_AUDIT_EVENTS } from "@hackos/shared/audit-events";
import { AUDIT_FIELDS } from "@hackos/shared/audit-fields";
import {
  type AuditEntryFacts,
  type AuditNames,
  type AuditReader,
  type AuditWords,
  auditActionLabel,
  auditFullSentence,
  auditSentence,
  auditSentenceText,
  auditShownChanges,
} from "@hackos/shared/audit-sentence";
import { describe, expect, it } from "vitest";
import en from "../locales/en/audit.json" with { type: "json" };
import es from "../locales/es/audit.json" with { type: "json" };
import gl from "../locales/gl/audit.json" with { type: "json" };
import { joinNames } from "./intl.js";

const LANGUAGES: Record<string, AuditWords> = { es, gl, en };

const reader = (language: string, names: AuditNames = {}): AuditReader => ({
  words: LANGUAGES[language]!,
  names,
  date: (iso) => iso.slice(11, 16),
  number: String,
  list: (items) => joinNames(language, items),
  capability: () => "Leer el registro",
  step: () => "Perfil",
});

const entry = (row: Partial<AuditEntryFacts>): AuditEntryFacts => ({
  entity_type: "role",
  entity_id: "2",
  action: "remove_user",
  actor_id: 1,
  actor_kind: "user",
  actor_name: "Ana",
  actor_surname: "López",
  before: null,
  after: null,
  ...row,
});

const say = (row: Partial<AuditEntryFacts>, names: AuditNames = {}, language = "es") =>
  auditSentenceText(auditFullSentence(entry(row), reader(language, names)));

const PAIRS = [AUDIT_EVENTS, RETIRED_AUDIT_EVENTS].flatMap((events) =>
  Object.entries(events).flatMap(([type, { actions }]) =>
    actions.map((action) => [type, action] as [string, string]),
  ),
);

describe("audit sentences (H53)", () => {
  it.each(Object.keys(LANGUAGES))("says every action of the catalogue in %s", (language) => {
    const words = LANGUAGES[language]!;
    const broken: string[] = [];
    for (const [type, action] of PAIRS) {
      const row = { entity_type: type, entity_id: "987654", action };
      const sentences = [
        say(row, {}, language),
        say({ ...row, actor_id: null, actor_kind: "system" }, {}, language),
        say({ ...row, subject_user_id: 1 }, {}, language),
        auditActionLabel(type, action, words),
      ];
      for (const text of sentences) {
        // No code, id or empty slot is left, and nothing joins badly around a missing name.
        if (
          !text ||
          /[{}#_]|987654|undefined|null|\s{2}|\s[,.:]|^\p{Ll}/u.test(text) ||
          (action.includes(".") && text.includes(action))
        )
          broken.push(`${type}/${action}: ${text}`);
      }
      if (say(row, {}, language) === "Ana López") broken.push(`${type}/${action}: no sentence`);
    }
    expect(broken).toEqual([]);
  });

  it.each(Object.keys(LANGUAGES))("only uses slots it can fill in %s", (language) => {
    const { said, self, bare, areas, fields } = LANGUAGES[language]!;
    const known = new Set<string>(["actor", "value", ...AUDIT_SLOTS]);
    const unknown = [said, self, bare]
      .flatMap((sentences) => Object.values(sentences as Record<string, Record<string, string>>))
      .flatMap((actions) => Object.values(actions))
      .flatMap((text) => [...text.matchAll(/\{(\w+)\}/g)].map(([, slot]) => slot!))
      .filter((slot) => !known.has(slot));
    expect(unknown).toEqual([]);
    expect(Object.keys(areas).sort()).toEqual([...AUDIT_AREAS].sort());
    expect(Object.keys(fields).sort()).toEqual(Object.keys(AUDIT_FIELDS).sort());
  });

  it("has a sentence without the value wherever one quotes a value", () => {
    const { said, bare } = LANGUAGES.es!;
    const missing = Object.entries(said as Record<string, Record<string, string>>).flatMap(
      ([type, actions]) =>
        Object.entries(actions)
          .filter(([action, text]) => text.includes("{value}") && !bare[type]?.[action])
          .map(([action]) => `${type}/${action}`),
    );
    expect(missing).toEqual([]);
  });

  it("names people and things, and links them", () => {
    const row = entry({ before: { userId: 7 } });
    const names = { "user:7": { name: "Pau Ruiz" }, "role:2": { name: "Organizer" } };
    const parts = auditSentence(row, reader("es", names));
    expect(auditSentenceText(parts)).toBe("Ana López quitó a Pau Ruiz del rol Organizer");
    expect(parts.flatMap((part) => part.ref ?? [])).toEqual([
      { kind: "user", id: "1" },
      { kind: "user", id: "7" },
      { kind: "role", id: "2" },
    ]);
  });

  it("says that something is gone instead of its number", () => {
    const row = { before: { userId: 7 } };
    const gone = { name: null, gone: true } as const;
    expect(say(row, { "user:7": gone, "role:2": gone })).toBe(
      "Ana López quitó a una persona que ya no está en hackOS del rol que ya no existe",
    );
    expect(say(row, { "user:7": gone, "role:2": { name: "Jurado", gone: true } })).toBe(
      "Ana López quitó a una persona que ya no está en hackOS del rol Jurado (ya no existe)",
    );
    expect(
      say({ entity_type: "room", action: "delete" }, { "room:2": { name: "Aula 1", gone: true } }),
    ).toBe("Ana López eliminó la sala Aula 1");
    expect(say({ entity_type: "project", action: "delete" }, { "project:2": gone })).toBe(
      "Ana López eliminó el proyecto",
    );
  });

  it("keeps a name the reader may not see out of the sentence", () => {
    expect(
      say(
        { entity_type: "project", action: "submit" },
        { "project:2": { name: null, hidden: true } },
      ),
    ).toBe("Ana López entregó el proyecto");
  });

  it("tells the executor of automatic and unknown entries apart", () => {
    const names = { "role:2": { name: "Hacker" }, "user:7": { name: "Pau" } };
    const row = { action: "assign_user", after: { userId: 7 }, actor_id: null };
    expect(say({ ...row, actor_kind: "system" }, names)).toBe(
      "El sistema añadió a Pau al rol Hacker",
    );
    expect(say({ ...row, actor_kind: "unknown" }, names)).toBe(
      "Alguien sin identificar añadió a Pau al rol Hacker",
    );
    expect(say({ ...row, actor_kind: "user" }, names)).toBe(
      "Una persona que ya no está en hackOS añadió a Pau al rol Hacker",
    );
    expect(say({ ...row, actor_id: 9, actor_name: null, actor_surname: null }, names)).toBe(
      "Una persona que ya no está en hackOS añadió a Pau al rol Hacker",
    );
  });

  it("still says something about an action that no longer exists", () => {
    expect(say({ entity_type: "old_thing", entity_id: "44", action: "old_action" })).toBe(
      "Ana López hizo un cambio que hackOS ya no registra",
    );
  });

  it("speaks of the person's own actions as theirs", () => {
    const names = { "application:3": { name: "Hackers" } };
    const row = {
      entity_type: "application_response",
      action: "submitted",
      subject_user_id: 1,
      about: { application: { kind: "application", id: "3" } as const },
    };
    expect(say(row, names)).toBe("Ana López envió su solicitud para Hackers");
  });

  it("says which way each permission went", () => {
    const state = (capability: string, state: string) => ({ capability, state });
    const change = (before: object[], after: object[]) =>
      say(
        {
          action: "set_capabilities",
          before: { capabilities: before },
          after: { capabilities: after },
        },
        { "role:2": { name: "Volunteer" } },
      );
    const role = "Ana López cambió los permisos del rol Volunteer";
    expect(change([], [state("audit:read", "allow")])).toBe(`${role}: dio leer el registro`);
    expect(change([state("audit:read", "allow")], [])).toBe(`${role}: quitó leer el registro`);
    expect(change([], [state("audit:read", "deny")])).toBe(`${role}: denegó leer el registro`);
    expect(change([state("audit:read", "allow")], [state("users:read", "allow")])).toBe(
      `${role}: dio leer el registro; quitó leer el registro`,
    );
  });

  it("only says nothing changed when nothing did", () => {
    const names = { "role:2": { name: "Volunteer" } };
    const row = { action: "update", before: { name: "A" }, after: { name: "A" } };
    expect(say(row, names)).toBe("Ana López editó el rol Volunteer sin cambiar nada");
    const hidden = { ...row, before: { notes: "[private]" }, after: { notes: "[private]" } };
    const role = "Ana López editó el rol Volunteer";
    const changed = entry({ ...hidden, changed_fields: ["notes"] });
    expect(say(changed, names)).toBe(`${role}: notas (contenido privado)`);
    expect(auditShownChanges(changed).map(({ key, after }) => [key, after])).toEqual([
      ["notes", "[private]"],
    ]);
    expect(say({ ...hidden, changed_fields: ["q_12"] }, names)).toBe(`${role}: contenido privado`);
    const mixed = {
      ...row,
      before: { name: "A", isVisible: true, notes: "[private]" },
      after: { name: "B", isVisible: false, notes: "[private]" },
      changed_fields: ["name", "isVisible", "notes"],
    };
    expect(say(mixed, names)).toMatch(/: nombre y .+; notas \(contenido privado\)$/);
  });

  it("follows an edit with the value it changed, or the fields", () => {
    const row = { entity_type: "event_config", entity_id: "1", action: "updated" };
    const closes = "projectSubmissionsCloseAt";
    expect(
      say({
        ...row,
        before: { [closes]: "2026-03-01T11:00:00.000Z", timezone: "Europe/Madrid" },
        after: { [closes]: "2026-03-01T12:00:00.000Z", timezone: "Europe/Madrid" },
      }),
    ).toBe("Ana López cambió los ajustes del evento: cierre de entregas, de 11:00 a 12:00");
    expect(
      say({
        entity_type: "schedule",
        action: "update",
        before: {
          title: "A",
          location: "Aula 1",
          ends_at: null,
          requires_scan: false,
          type: "talk",
        },
        after: {
          title: "B",
          location: "Aula 2",
          endsAt: "2026-03-01T12:00:00Z",
          requiresScan: true,
        },
      }),
    ).toBe("Ana López editó la actividad: título, lugar, termina y 1 más");
  });

  it("joins the people of consecutive entries", () => {
    const names = Object.fromEntries(
      ["Pau", "Marta", "Uxía", "Brais"].map((name, id) => [`user:${id}`, { name }]),
    );
    const people = [0, 1, 2, 3].map((id) => ({ kind: "user" as const, id: String(id) }));
    const row = entry({ action: "assign_user", after: { userId: 0 } });
    const text = (count: number) =>
      auditSentenceText(auditSentence(row, reader("es", names), people.slice(0, count)));
    expect(text(2)).toBe("Ana López añadió a Pau y Marta al rol");
    expect(text(4)).toBe("Ana López añadió a Pau, Marta y 2 más al rol");
  });
});

describe("audit changes (H53)", () => {
  const facts = (row: Partial<AuditFacts>): AuditFacts => entry(row);

  it("leaves out what the sentence already says", () => {
    expect(auditShownChanges(facts({ before: { userId: 7 } }))).toEqual([]);
    expect(
      auditShownChanges(
        facts({
          entity_type: "room",
          action: "pause",
          before: { isPaused: false },
          after: { isPaused: true },
        }),
      ),
    ).toEqual([]);
  });

  it("compares permissions by name and reads both spellings of a field", () => {
    const changes = auditChanges(
      facts({
        action: "update",
        before: {
          capabilities: [{ capability: "audit:read", state: "inherit" }],
          event_access: false,
        },
        after: { eventAccess: true, capabilities: [{ capability: "audit:read", state: "allow" }] },
      }),
    );
    expect(changes.map(({ key, before, after }) => [key, before, after])).toEqual([
      ["eventAccess", false, true],
      ["capabilities.audit:read", "inherit", "allow"],
    ]);
  });

  it("does not take permissions away when the new side does not list them", () => {
    const before = { name: "A", capabilities: [{ capability: "audit:read", state: "allow" }] };
    const changes = auditChanges(facts({ action: "update", before, after: { name: "B" } }));
    expect(changes.map((change) => change.key)).toEqual(["name"]);
  });

  it("does not take a field the new side never recorded for a removed one", () => {
    const changes = auditChanges(
      facts({ action: "update", before: { name: "A", isVisible: true }, after: { name: "B" } }),
    );
    expect(changes.map((change) => change.key)).toEqual(["name"]);
  });

  it("names private fields that changed and drops fields without words", () => {
    const changes = auditChanges(
      facts({
        entity_type: "user",
        action: "staff_notes_updated",
        after: { changed_fields: ["notes", "q_12_internal"] },
        changed_fields: ["notes", "q_12_internal"],
      }),
    );
    expect(changes.map((change) => [change.key, change.after])).toEqual([["notes", "[private]"]]);
  });

  it("collects every id that needs a name", () => {
    const refs = auditRefs(
      facts({
        entity_type: "queue_group",
        action: "queue_group.set_rooms",
        before: { rooms: [1] },
        after: { rooms: [1, 3] },
      }),
    );
    expect(refs).toContainEqual({ kind: "room", id: "3" });
    expect(refs).toContainEqual({ kind: "queue", id: "2" });
  });
});
