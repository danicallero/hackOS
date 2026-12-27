import { isDeepStrictEqual } from "node:util";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import {
  type ApproveTranslations,
  CONTENT_CAPABILITIES,
  CURRENT_EDITION_CONTENT,
  collectLocalizedTexts,
  type TranslatableContent,
  type TranslationChange,
  withLocalizedText,
} from "@hackos/shared/translation";
import { pool } from "../../db/pool.js";
import { type AuthorizationContext, userHasAnyCapability } from "../../lib/capabilities.js";
import { requestEditionOverride } from "../../lib/edition.js";
import type { LocalizedContent, LocalizedContentSource } from "../../lib/localized-content.js";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "../../runtime/errors.js";
import { applicationTexts } from "../applications/admin.routes.js";
import { certificateTexts } from "../certificates/types.js";
import { challengeTexts } from "../challenges/service.js";
import { onboardingTexts } from "../event/onboarding-config.js";
import { eventTexts } from "../event/routes.js";
import { intoleranceTexts } from "../logistics/intolerances.js";
import { scheduleTexts } from "../logistics/schedule.js";
import { announcementTexts } from "../notifications/announcements-service.js";
import { projectFormTexts } from "../projects/native.js";
import { roomTexts } from "../queue/room-texts.js";
import { rsvpTexts } from "../rsvps/settings.js";
import { sponsorPageTexts } from "../sponsor-access/pages.js";
import { enterpriseTexts, sponsorFaqTexts } from "../sponsors/service.js";
import { sponsorActivityTexts } from "../sponsors/sponsor-slots.js";
import {
  analyzeTexts,
  type MemoryPair,
  recordReview,
  rememberPairs,
} from "../translations/memory.js";

const SOURCES: readonly LocalizedContentSource[] = [
  announcementTexts,
  scheduleTexts,
  roomTexts,
  rsvpTexts,
  challengeTexts,
  enterpriseTexts,
  sponsorActivityTexts,
  sponsorPageTexts,
  sponsorFaqTexts,
  applicationTexts,
  projectFormTexts,
  certificateTexts,
  eventTexts,
  onboardingTexts,
  intoleranceTexts,
];

const mayEdit = (context: AuthorizationContext, source: LocalizedContentSource) =>
  userHasAnyCapability(context, CONTENT_CAPABILITIES[source.type]);

const inViewedEdition = (source: LocalizedContentSource) =>
  !CURRENT_EDITION_CONTENT.includes(source.type) || requestEditionOverride() === null;

/** H50: every multilingual text the caller may edit, with what each one still needs. */
export async function listTranslatableContent(
  context: AuthorizationContext,
): Promise<TranslatableContent[]> {
  const actorId = context.userId;
  if (actorId == null) throw new UnauthorizedError();
  const records: {
    source: LocalizedContentSource;
    id: string;
    label: string;
    content: LocalizedContent;
  }[] = [];
  for (const source of SOURCES) {
    if (!inViewedEdition(source) || !(await mayEdit(context, source))) continue;
    for (const record of await source.list(pool, actorId)) records.push({ source, ...record });
  }
  const texts = records.map((record) => collectLocalizedTexts(record.content));
  const states = await analyzeTexts(
    pool,
    texts.flat().map((text) => text.values),
  );
  let position = 0;
  return records.flatMap(({ source, id, label }, index) => {
    const own = (texts[index] ?? []).map((text) => ({
      ...text,
      ...(states[position++] as (typeof states)[number]),
    }));
    const written = own.filter((text) => text.source !== null);
    return written.length === 0
      ? []
      : [
          {
            type: source.type,
            id,
            label,
            detectSource: source.detectSource === true,
            completeLanguages: source.completeLanguages === true,
            texts: written,
          },
        ];
  });
}

const same = (a: string, b: string) => a.trim() === b.trim();

/** Only what the reviewer saw is approved: a text edited meanwhile is a conflict. */
function applyChanges(content: LocalizedContent, changes: TranslationChange[]): LocalizedContent {
  const stored = new Map(
    collectLocalizedTexts(content).map((text) => [text.field, text.values] as const),
  );
  return changes.reduce((next, change) => {
    const values = stored.get(change.field);
    if (
      !values ||
      !same(values[change.source], change.sourceText) ||
      !same(values[change.target], change.previousText)
    )
      throw new ConflictError("This text changed since it was opened for review", {
        code: ERROR_REASONS.TRANSLATION_CHANGED,
        field: change.field,
      });
    return withLocalizedText(next, change.field, change.target, change.targetText.trim());
  }, content);
}

export async function approveTranslations(
  context: AuthorizationContext,
  { type, id, changes }: ApproveTranslations,
): Promise<void> {
  const actorId = context.userId;
  if (actorId == null) throw new UnauthorizedError();
  const source = SOURCES.find((item) => item.type === type);
  if (!source || !inViewedEdition(source)) throw new NotFoundError("Content not found");
  if (!(await mayEdit(context, source))) throw new ForbiddenError();
  const textChanges = changes.some((change) => !same(change.previousText, change.targetText));
  const pairs: MemoryPair[] = changes.map((change) => ({
    source: change.source,
    sourceText: change.sourceText,
    target: change.target,
    targetText: change.targetText,
    origin: "staff",
    isWhole: true,
  }));
  // Confirming that a translation still fits its edited original changes no record.
  if (!textChanges) {
    const record = (await source.list(pool, actorId)).find((item) => item.id === id);
    if (!record) throw new NotFoundError("Content not found");
    applyChanges(record.content, changes);
    await recordReview(actorId, pairs, { type, id });
  } else {
    await source.edit(actorId, id, (content) => {
      const next = applyChanges(content, changes);
      if (isDeepStrictEqual(next, content))
        throw new ConflictError("Nothing to save", { code: ERROR_REASONS.TRANSLATION_CHANGED });
      return next;
    });
    await rememberPairs(pool, pairs);
  }
}
