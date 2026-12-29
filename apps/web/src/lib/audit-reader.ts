"use client";

// H53: what the audit sentences need to know about whoever reads them.

import type { AuditFacts, AuditRef } from "@hackos/shared/audit-about";
import {
  type AuditNames,
  type AuditReader,
  type AuditWords,
  auditArea,
} from "@hackos/shared/audit-sentence";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { intlLocales, joinNames } from "@hackos/shared/intl";
import en from "@hackos/shared/locales/en/audit.json";
import es from "@hackos/shared/locales/es/audit.json";
import gl from "@hackos/shared/locales/gl/audit.json";
import { useMemo } from "react";
import { capabilityTitle } from "./capability-presentation";
import { eventDateFormat, formatEventDate } from "./datetime";
import { type MessageKey, type Translate, useLocale } from "./i18n";
import { useSessionContext } from "./session";
import type { Language } from "./types";

/** An action without its sentence in one language does not compile here. */
export const AUDIT_WORDS: Record<Language, AuditWords> = { es, gl, en };

const STEP_KEYS: Record<string, MessageKey> = {
  welcome: "onboardingStepWelcome",
  profile: "onboardingStepProfile",
  dietary: "onboardingStepDietary",
  networking: "onboardingStepNetworking",
  mentor: "onboardingStepMentor",
  mentor_profile: "onboardingStepMentor",
  rsvp: "onboardingStepRsvp",
  notifications: "onboardingStepNotifications",
  share: "onboardingStepShare",
  completion: "onboardingStepCompletion",
};

export function auditReader(names: AuditNames, t: Translate, language: Language): AuditReader {
  return {
    words: AUDIT_WORDS[language],
    names,
    date: (iso) => formatEventDate(iso, language, "dateTime"),
    period: (startsAt, endsAt) =>
      eventDateFormat(language, "dayMonthTime").formatRange(new Date(startsAt), new Date(endsAt)),
    number: (value) => value.toLocaleString(intlLocales(language)),
    list: (items) => joinNames(language, items),
    capability: (key) => capabilityTitle(key, t),
    step: (key) => (STEP_KEYS[key] ? t(STEP_KEYS[key]) : ""),
  };
}

export function useAuditReader(names: AuditNames): AuditReader {
  const { t, language } = useLocale();
  return useMemo(() => auditReader(names, t, language), [t, language, names]);
}

/** The part of hackOS an entry belongs to; "" when it has none any more. */
export function auditAreaLabel(row: AuditFacts, reader: AuditReader): string {
  const area = auditArea(row.entity_type);
  return area ? reader.words.areas[area] : "";
}

/** Where a person or a thing opens; null when it has no page or this reader may not open it. */
export function useAuditHref(): (ref: AuditRef, row?: AuditFacts) => string | null {
  const { can, canAny } = useSessionContext();
  return ({ kind, id }, row) => {
    // The form's name in "aceptó la solicitud de…" opens that person's own answers.
    if (kind === "application" && row?.entity_type === "application_response")
      return canAny(CAPABILITIES.APPLICATIONS_REVIEW, CAPABILITIES.APPLICATIONS_DECIDE)
        ? `/applications/response/${row.entity_id}`
        : null;
    const pages: Partial<Record<AuditRef["kind"], [string, boolean]>> = {
      user: [`/users/${id}`, can(CAPABILITIES.USERS_READ)],
      role: [`/permissions/${id}`, can(CAPABILITIES.PERMISSIONS_MANAGE)],
      room: ["/queue/rooms", can(CAPABILITIES.QUEUE_ADMIN)],
      queue: [
        `/queue/queues/${id}`,
        canAny(CAPABILITIES.QUEUE_ADMIN, CAPABILITIES.SPONSORS_MANAGE),
      ],
      challenge: [
        `/challenges/${id}`,
        canAny(
          CAPABILITIES.SPONSORS_MANAGE,
          CAPABILITIES.QUEUE_ADMIN,
          CAPABILITIES.CHALLENGES_MANAGE,
        ),
      ],
      project: [`/projects/${id}`, canAny(CAPABILITIES.PROJECTS_READ, CAPABILITIES.PROJECTS_EDIT)],
      company: [`/enterprises/${id}`, can(CAPABILITIES.SPONSORS_MANAGE)],
      application: [
        `/applications/${id}`,
        canAny(
          CAPABILITIES.APPLICATIONS_MANAGE,
          CAPABILITIES.APPLICATIONS_REVIEW,
          CAPABILITIES.APPLICATIONS_DECIDE,
        ),
      ],
      campaign: [`/campaigns/${id}`, can(CAPABILITIES.CAMPAIGNS_READ)],
      schedule: ["/schedule", can(CAPABILITIES.SCHEDULE_MANAGE)],
      edition: ["/settings/event", can(CAPABILITIES.EVENT_MANAGE)],
    };
    const page = pages[kind];
    return page?.[1] ? page[0] : null;
  };
}
