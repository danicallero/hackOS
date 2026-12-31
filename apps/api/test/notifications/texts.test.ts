import "./env.js";
import { LANGS, type Language } from "@hackos/shared/locale";
import copy from "@hackos/shared/locales/en/email.json" with { type: "json" };
import { describe, expect, it } from "vitest";
import {
  type EmailPayload,
  hasRenderableContent,
  renderPushTemplate,
} from "../../src/modules/notifications/templates.js";

const team = { name: "Ada", teamName: "Los Percebes", challengeName: "Mejor uso de Rust" };
const room = { roomName: "A2.1" };

/** H50, H51: what each sender passes, for every short text there is. */
const VARS: Record<string, Record<string, unknown>> = {
  "queue.precall": { ...team, etaMinutes: "8" },
  "queue.called": { ...team, ...room, locationPrefix: "Planta 2. " },
  "queue.enter": { ...team, ...room },
  "queue.message": { ...team, senderName: "Croquetas Cuánticas SL", message: "Traed el portátil" },
  "queue.staff.called": { ...team, ...room },
  "queue.staff.enter": { ...team, ...room },
  "project.invite": { inviterName: "Ada", projectName: "Kelp" },
  "application.waitlisted": { applicationName: "Participantes", eventName: "HackUDC 2027" },
  "application.decision.accepted": {
    decision: "accepted",
    eventName: "HackUDC 2027",
    deadline: "1 de febrero de 2027, 18:00 CET",
    decisionDetails: "[Confirmar](https://hackos.test/applications/confirm#token=secret)",
  },
  "schedule.reminder": { title: "Cena", day: "sábado", time: "21:00", locationSuffix: ", Hall" },
  "rsvp.reminder": {
    names: "Cena y Desayuno",
    deadline: "19 de febrero, 18:00",
    items: "• Cena",
    url: "https://hackos.test/settings/profile?tab=attendance",
  },
  "helpdesk.request": { topics: "Docker", location: "Mesa 12", description: "No arranca" },
  "helpdesk.requestOther": { topics: "", location: "Mesa 12", description: "No arranca" },
  "helpdesk.onMyWay": { helperName: "Ada", location: "Mesa 12", meetingLocation: null },
  "helpdesk.meetAt": { helperName: "Ada", location: "Mesa 12", meetingLocation: "Hall" },
  "helpdesk.released": { helperName: "Ada" },
  "helpdesk.cancelled": { place: "Mesa 12" },
  "helpdesk.resolved": { actorName: "Ada" },
  "campaign.scheduleFailed": {
    deliveryName: "Últimas plazas",
    reasonCode: "campaign_schedule_missed",
  },
  "campaign.postNotPublished": {
    deliveryName: "Últimas plazas",
    reasonCode: "campaign_publication_missed",
  },
  "campaign.postInDoubt": { deliveryName: "Últimas plazas" },
  "campaign.reviewRequested": { companyName: "Acme" },
  "campaign.reviewApproved": { companyName: "Acme", deliveryName: "Últimas plazas" },
  "campaign.reviewChanges": {
    companyName: "Acme",
    deliveryName: "Últimas plazas",
    comment: "El logo es el antiguo",
  },
};

function shortTexts(node: object, path: string[] = []): string[] {
  if ("title" in node) return [path.join(".")];
  return Object.entries(node).flatMap(([key, child]) => shortTexts(child, [...path, key]));
}

/** `application.decision` is what its sender writes; the decision chooses the text. */
const payloadOf = (key: string, vars = VARS[key]): EmailPayload => ({
  template: key.replace(/\.accepted$/, ""),
  vars,
});

const render = (key: string, language: Language, vars?: Record<string, unknown>) =>
  renderPushTemplate(payloadOf(key, { ...VARS[key], ...vars }), language);

describe("the text of each notice, in the inbox and on the phone (H50, H51)", () => {
  it("covers every short text there is", () => {
    expect(Object.keys(VARS).sort()).toEqual(shortTexts(copy.push).sort());
  });

  describe.each(LANGS)("in %s", (language) => {
    it.each(Object.keys(VARS))("%s", (key) => {
      const { title, body } = render(key, language);
      for (const text of [title, body]) {
        expect(text.trim()).not.toBe("");
        expect(text).not.toMatch(/\{\{|\}\}|https?:|undefined|null/);
        expect(text).not.toMatch(/^(?:Hi|Hola|Ola)\b/);
        expect(text).not.toMatch(/\d ?m\b/);
      }
    });
  });

  it("counts one minute as one (H38)", () => {
    const body = (language: Language, etaMinutes: string) =>
      render("queue.precall", language, { etaMinutes }).body;
    expect(LANGS.map((language) => body(language, "1")).join("\n")).not.toMatch(
      /1|minutes|minutos/,
    );
    expect(body("es", "1")).toBe(
      "Aún no vayáis a la sala. Llamaremos a Los Percebes para Mejor uso de Rust en un minuto, más o menos.",
    );
    expect(body("es", "0")).toBe(body("es", "1"));
    expect(body("es", "2")).toContain("en unos 2 minutos");
  });

  it("says the deadline of a spot and none of its links (H15)", () => {
    expect(render("application.decision.accepted", "es")).toEqual({
      title: "Tu solicitud para HackUDC 2027 ha sido aceptada",
      body: "Confirma tu plaza antes del 1 de febrero de 2027, 18:00 CET.",
    });
  });

  it("keeps the words of a link that somebody wrote", () => {
    const written = { subject: "Autobús", body: "Mirad [el horario](https://hackos.test/bus)." };
    expect(renderPushTemplate(written, "es").body).toBe("Mirad el horario.");
  });

  it("refuses a notice without a short text instead of sending its email", () => {
    const emailOnly = { template: "application.returned", vars: {} };
    expect(hasRenderableContent(emailOnly, "push")).toBe(false);
    expect(hasRenderableContent(emailOnly, "email")).toBe(true);
    expect(() => renderPushTemplate(emailOnly, "es")).toThrow("application.returned");
  });
});
