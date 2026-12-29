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
  period: (startsAt, endsAt) => `${startsAt.slice(11, 16)}–${endsAt.slice(11, 16)}`,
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

/** The actions whose sentence names no person or thing. */
const NAMELESS = {
  onlyOne: [
    "brand_colors/updated",
    "brand_file/deleted",
    "brand_file/replaced",
    "brand_file/uploaded",
    "certificate_settings/certificate_settings.update",
    "enterprise/reordered",
    "discord_settings/updated",
    "event_config/onboarding.config_updated",
    "event_config/updated",
    "event_email_reminder/cancelled",
    "event_email_reminder/expired",
    "event_email_reminder/queued",
    "event_email_reminder/scheduled",
    "helpdesk_schedule/replaced",
    "live_activity_settings/update",
    "notification_automation_settings/update",
    "project_form/update",
    "queue_draw/draw",
    "queue_draw/redraw",
    "queue_reset/reset",
    "queue_settings/update",
    "review_fixture_generation/regenerated",
    "sponsor_faq/updated",
    "sponsor_page_instructions/updated",
    "sponsor_slot_settings/update",
    "wallet_settings/artwork_reset",
    "wallet_settings/reset_to_environment",
    "wallet_settings/updated",
    "wallet_artwork/uploaded",
  ],
  everyone: [
    "activity_export/export",
    "application_batch_export/export",
    "audit_export/export",
    "certificate_export/export",
    "presence_export/export",
    "project_export/export",
    "stand_codes/stand_codes.exported",
    "wallet_operation/alert_queued",
  ],
  keptOutOnPurpose: [
    "anonymous_participant/anonymized",
    "content_report/content_report.actioned",
    "content_report/content_report.created",
    "content_report/content_report.dismissed",
  ],
  hasNoName: [
    "announcement/fixture_scope_marked",
    "data_subject_request/fixture_scope_marked",
    "email/test_email_sent",
    "invite/accept",
    "statistics_scope_panel/access_changed",
    "statistics_scope_role_access/access_removed",
    "user_invite_link/accept",
    "user_invite_link/create",
    "user_invite_link/update",
    "user_invite_link/withdraw",
  ],
};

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
    const { said, self, bare, cases, areas, fields } = LANGUAGES[language]!;
    const known = new Set<string>(["actor", "value", "things", ...AUDIT_SLOTS]);
    const unknown = [said, self, bare, ...Object.values(cases)]
      .flatMap((sentences) => Object.values(sentences as Record<string, Record<string, string>>))
      .flatMap((actions) => Object.values(actions))
      .flatMap((text) => [...text.matchAll(/\{(\w+)\}/g)].map(([, slot]) => slot!))
      .filter((slot) => !known.has(slot));
    expect(unknown).toEqual([]);
    expect(Object.keys(areas).sort()).toEqual([...AUDIT_AREAS].sort());
    expect(Object.keys(fields).sort()).toEqual(Object.keys(AUDIT_FIELDS).sort());
  });

  it.each(Object.keys(LANGUAGES))("names what it is about in %s", (language) => {
    const said = LANGUAGES[language]!.said as Record<string, Record<string, string>>;
    const nameless = Object.entries(AUDIT_EVENTS).flatMap(([type, { actions }]) =>
      actions
        .map((action) => `${type}/${action}`)
        .filter((pair) => !/\{(?!actor\})\w+\}/.test(said[type]![pair.slice(type.length + 1)]!)),
    );
    // An action that names nothing has to be here, under why it cannot.
    expect(nameless.sort()).toEqual(Object.values(NAMELESS).flat().sort());
  });

  it("has a sentence without the value wherever one quotes a value or several things", () => {
    const { said, bare } = LANGUAGES.es!;
    const missing = Object.entries(said as Record<string, Record<string, string>>).flatMap(
      ([type, actions]) =>
        Object.entries(actions)
          .filter(([action, text]) => /\{(?:value|things)\}/.test(text) && !bare[type]?.[action])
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

describe("sentences that say what was done (H53)", () => {
  const discord = (action: string, side: object) =>
    say(
      { entity_type: "user", entity_id: "7", action, ...side, changed_fields: ["discordRole"] },
      {
        "user:7": { name: "Pau" },
      },
    );

  it("names the Discord role, and says less when an old entry hid it", () => {
    expect(discord("discord_role_given", { after: { discordRole: "Mentor" } })).toBe(
      "Pau recibió el rol Mentor en Discord",
    );
    expect(discord("discord_role_taken", { before: { discordRole: "Mentor" } })).toBe(
      "Pau perdió el rol Mentor en Discord",
    );
    expect(discord("discord_role_given", { after: { discordRole: "[private]" } })).toBe(
      "Pau recibió un rol en Discord",
    );
  });

  it("says which Discord roles were paired, also in the entries that kept them as a text", () => {
    const row = { entity_type: "discord_settings", entity_id: "server", action: "updated" };
    const pair = (name: string) => ({ hackosRole: name, discordRole: `${name}s` });
    const settings = "Ana López cambió los ajustes de Discord: roles de hackOS y de Discord";
    const change = (before: unknown, after: unknown) =>
      say({ ...row, before: { discordRolePairs: before }, after: { discordRolePairs: after } });
    expect(change([pair("Mentor")], [pair("Hacker")])).toBe(
      `${settings}, añadió Hacker → Hackers, quitó Mentor → Mentors`,
    );
    expect(change("Mentor: Mentors", "Mentor: Mentors, Hacker: Hackers")).toBe(
      `${settings}, añadió Hacker → Hackers`,
    );
    expect(change(null, "Mentor: Mentors")).toBe(`${settings}, añadió Mentor → Mentors`);
    expect(change([], ["Mentor", "Hacker", "Sponsor", "Staff"].map(pair))).toBe(
      `${settings}, añadió Mentor → Mentors, Hacker → Hackers y 2 más`,
    );
  });

  it("says which hours changed without naming them twice", () => {
    const day = (from: string, to: string) => ({
      startsAt: `2026-03-01T${from}:00.000Z`,
      endsAt: `2026-03-01T${to}:00.000Z`,
    });
    const desk = { entity_type: "helpdesk_schedule", entity_id: "1", action: "replaced" };
    const hours = {
      before: { windows: [day("10:00", "14:00")], eventAccessOnly: false, configured: true },
      after: { windows: [day("10:00", "18:00")], eventAccessOnly: false, configured: true },
      changed_fields: ["windows"],
    };
    expect(say({ ...desk, ...hours })).toBe(
      "Ana López cambió el horario de ayuda: añadió 10:00–18:00, quitó 10:00–14:00",
    );
    expect(say({ ...desk, ...hours }, {}, "en")).toBe(
      "Ana López changed the help desk hours: added 10:00–18:00, removed 10:00–14:00",
    );
    const both = { ...hours, after: { ...hours.after, eventAccessOnly: true } };
    expect(say({ ...desk, ...both }, {}, "en")).toMatch(
      /hours: added 10:00–18:00, removed 10:00–14:00; \S/,
    );
    const helper = {
      entity_type: "helper_profile",
      entity_id: "7",
      action: "availability_updated",
    };
    const names = { "user:7": { name: "Pau" } };
    const old = { ...helper, changed_fields: ["intervals"], before: { intervals: 1 } };
    for (const intervals of [1, 2])
      expect(say({ ...old, after: { intervals } }, names)).toBe(
        "Ana López cambió cuándo puede ayudar Pau",
      );
  });

  it("names the roles that came with a place", () => {
    const row = {
      entity_type: "application_response",
      action: "confirmed",
      subject_user_id: 1,
      about: { application: { kind: "application", id: "3" } as const },
      before: { status: "accepted" },
      after: { status: "confirmed", grantedRoleIds: [5, 6] },
    };
    const names = {
      "application:3": { name: "Mentor" },
      "role:5": { name: "Mentor" },
      "role:6": { name: "Staff" },
    };
    expect(say(row, names)).toBe(
      "Ana López confirmó su plaza en Mentor: roles que recibió, Mentor y Staff",
    );
  });

  it("gives the number of the batch that was finished, deleted or chosen", () => {
    const names = { "application:2": { name: "Mentor" } };
    const wave = (action: string) =>
      say(
        {
          entity_type: "application",
          action,
          before: { active_decision_wave: 2 },
          after: { active_decision_wave: 3 },
        },
        names,
        "en",
      );
    expect(wave("decision_wave_completed")).toBe(
      "Ana López finished batch 2 of decisions for Mentor",
    );
    expect(wave("decision_wave_deleted")).toBe("Ana López deleted batch 2 of decisions for Mentor");
    expect(wave("decision_wave_created")).toBe("Ana López created batch 3 of decisions for Mentor");
  });

  it("never follows a creation with the private fields it holds", () => {
    const hidden = { name: "[private]", discordRole: "[private]", eventKey: "[private]" };
    const said = PAIRS.filter(
      ([, action]) => !/(?:^|[._])(?:update|updated|profile_update)$/.test(action),
    )
      .map(([entity_type, action]) =>
        say({ entity_type, action, after: hidden, changed_fields: Object.keys(hidden) }),
      )
      .filter((text) => text.includes("privado"));
    expect(said).toEqual([]);
  });

  it.each(Object.keys(LANGUAGES))("never repeats the name of a field in %s", (language) => {
    const label = LANGUAGES[language]!.fields.scannable.toLowerCase();
    const row = {
      entity_type: "enterprise",
      action: "stand.scannable_changed",
      before: { scannable: false },
      after: { scannable: true },
    };
    const text = say(row, {}, language).toLowerCase();
    expect(text.split(label)).toHaveLength(2);
    expect(text).toMatch(/: \S+ .+/);
  });
});

describe("sentences about several things (H53)", () => {
  const topics = {
    entity_type: "help_topic",
    action: "merged",
    before: { names: ["ReactJS", "React.js"] },
    after: { mergedIds: [5, 6] },
  };

  it("names what was merged and into what", () => {
    const names = { "topic:2": { name: "React" } };
    expect(say(topics, names)).toBe(
      "Ana López juntó ReactJS y React.js con el tema de ayuda React",
    );
    expect(say(topics, names, "gl")).toBe(
      "Ana López xuntou ReactJS e React.js co tema de axuda React",
    );
    expect(say(topics, names, "en")).toBe(
      "Ana López merged ReactJS and React.js into the help topic React",
    );
  });

  it("looks up the ids of an old entry, and says less when nobody knows them", () => {
    const row = { entity_type: "university", action: "merged", after: { mergedIds: [5, 6] } };
    const names = { "university:2": { name: "UDC" } };
    const gone = { "university:6": { name: null, gone: true } } as const;
    expect(say(row, { ...names, "university:5": { name: "Coruña", gone: true }, ...gone })).toBe(
      "Ana López juntó Coruña y 1 más con la universidad UDC",
    );
    expect(say(row, { ...names, ...gone })).toBe("Ana López juntó varias universidades en UDC");
  });

  it("says what was done to a list of answers", () => {
    const row = { entity_type: "form_library", entity_id: "a-b", action: "curate" };
    const names = { "library:a-b": { name: "Ciudad" }, "answer:9": { name: "A Coruña" } };
    const curate = (after: object) => say({ ...row, after }, names);
    const merge = { sourceIds: [7], targetId: 9 };
    const none = { renames: [], deleteIds: [] };
    expect(curate({ ...none, names: ["Coruña"], name: "A Coruña", merge })).toBe(
      "Ana López juntó Coruña con A Coruña en la lista Ciudad",
    );
    expect(curate({ ...none, names: ["Lugoo"], name: "Lugo", renames: [{ id: 3 }] })).toBe(
      "Ana López cambió Lugoo por Lugo en la lista Ciudad",
    );
    expect(curate({ ...none, names: ["Vigo", "Ourense"], deleteIds: [1, 2] })).toBe(
      "Ana López quitó Vigo y Ourense de la lista Ciudad",
    );
    expect(curate({ ...none, merge })).toBe("Ana López cambió las respuestas de la lista Ciudad");
    expect(say({ ...row, action: "propose", after: { id: 9, name: "[private]" } }, names)).toBe(
      "Ana López añadió A Coruña a la lista Ciudad",
    );
  });

  it("names the activities of a bulk change and which way it went", () => {
    const names = Object.fromEntries(
      ["Charla", "Cena", "Taller", "Cierre"].map((name, id) => [`schedule:${id}`, { name }]),
    );
    const bulk = (action: string, after: object) =>
      say({ entity_type: "schedule", entity_id: "batch:x", action, after }, names);
    expect(bulk("set_visibility", { ids: [0, 1], visibility: "shown", updated: 2 })).toBe(
      "Ana López mostró Charla y Cena en el programa",
    );
    expect(bulk("set_visibility", { ids: [0, 1, 2, 3], visibility: "hidden" })).toBe(
      "Ana López ocultó Charla, Cena y 2 más del programa",
    );
    expect(bulk("set_publish_at", { ids: [0], publishAt: null, updated: 1 })).toBe(
      "Ana López quitó la fecha de publicación de Charla",
    );
    const dated = {
      entity_type: "schedule",
      entity_id: "batch:publish_at",
      action: "set_publish_at",
      before: { rows: [{ id: 0, publish_at: null }] },
      after: { ids: [0], publishAt: "2026-03-01T12:00:00.000Z", updated: 1 },
    };
    expect(say(dated, names)).toBe("Ana López programó la publicación de Charla para el 12:00");
  });

  it("names both applicants of a duplicate case", () => {
    const names = {
      "user:7": { name: "Pau Ruiz" },
      "user:8": { name: null, gone: true },
      "application:3": { name: "Hackers" },
    } as const;
    const row = {
      entity_type: "application_duplicate_case",
      about: { application: { kind: "application", id: "3" } } as const,
      things: [{ kind: "user", id: "7" } as const, { kind: "user", id: "8" } as const],
    };
    expect(say({ ...row, action: "merge_proposed" }, names)).toBe(
      "Ana López propuso juntar las solicitudes de Pau Ruiz y una persona que ya no está en hackOS para Hackers",
    );
    expect(say({ ...row, action: "cancelled", before: { status: "dismissed" } }, names)).toBe(
      "Ana López volvió a marcar como repetidas las solicitudes de Pau Ruiz y una persona que ya no está en hackOS para Hackers",
    );
    expect(say({ ...row, things: [], action: "dismissed" }, names)).toBe(
      "Ana López descartó que dos solicitudes fueran de la misma persona",
    );
  });

  it("says which question of the project a file answers", () => {
    const row = {
      entity_type: "project",
      action: "file_upload",
      after: { key: "[private]", fieldKey: "logo" },
    };
    const names = { "project:2": { name: "Marea" }, "question:logo": { name: "Logotipo" } };
    expect(say(row, names)).toBe(
      "Ana López subió un archivo a la pregunta Logotipo del proyecto Marea",
    );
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
