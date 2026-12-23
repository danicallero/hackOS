"use client";

import { useState } from "react";
import { Celebration } from "@/components/common/celebration";
import { EmptyArt } from "@/components/common/empty-art";
import { OutcomePanel } from "@/components/common/outcome-panel";
import { Button } from "@/components/ui/button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { type ComponentDoc, MatrixRow, Preview, prop, requiredProp } from "./doc-kit";
import { union } from "./doc-props";

const OUTCOME_ARTS = ["party", "gift", "sad", "goodbye", "queue", "clock", "inbox"] as const;
type OutcomeArt = (typeof OUTCOME_ARTS)[number];

function PlaceOffered({ art }: { art?: OutcomeArt }) {
  const { t } = useLocale();
  return (
    <OutcomePanel art={art} title={t("youreInConfirmTitle")} description={t("youreInConfirmDesc")}>
      <Button>{t("confirmPlace")}</Button>
    </OutcomePanel>
  );
}

function TitleOnly({ title, art }: { title: MessageKey; art?: OutcomeArt }) {
  const { t } = useLocale();
  return <OutcomePanel art={art} title={t(title)} />;
}

export const OUTCOME_PANEL_DOC: ComponentDoc = {
  purpose: "dsDocOutcomePanelPurpose",
  usage: "dsDocOutcomePanelUsage",
  related: ["messages", "celebration", "empty-state", "alert", "illustrations"],
  accessibility: "dsDocOutcomePanelA11y",
  playground: (values) => (
    <OutcomePanel
      art={values.art as OutcomeArt}
      title={String(values.title)}
      description={String(values.description)}
    />
  ),
  preview: (
    <Preview className="block">
      <PlaceOffered />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-6">
      {OUTCOME_ARTS.map((art) => (
        <MatrixRow key={art} label={art}>
          {art === "sad" ? (
            <TitleOnly art={art} title="applicationRejectedTitle" />
          ) : (
            <PlaceOffered art={art} />
          )}
        </MatrixRow>
      ))}
    </Preview>
  ),
  props: [
    { ...requiredProp("title", "string", "dsPropTitle"), sample: "youreInConfirmTitle" },
    {
      name: "art",
      type: union(OUTCOME_ARTS),
      values: OUTCOME_ARTS,
      default: '"party"',
      description: "dsPropEmptyStateArt",
    },
    {
      name: "description",
      type: "string",
      description: "dsPropOutcomePanelDescription",
      sample: "youreInConfirmDesc",
    },
    prop("children", "ReactNode", "dsPropOutcomePanelChildren"),
  ],
  guidelines: [
    {
      do: { text: "dsDocOutcomePanelDo1", demo: <PlaceOffered /> },
      dont: { text: "dsDocOutcomePanelDont1", demo: <TitleOnly title="projectSaved" /> },
    },
  ],
};

const CELEBRATIONS = {
  party: { art: "party", trigger: "confirmPlace", title: "placeConfirmedSeeYou" },
  project: { art: "ship", trigger: "projectSubmitCta", title: "projectSubmittedTitle" },
  application: {
    art: "ship",
    trigger: "submitApplication",
    title: "applicationSubmittedTitle",
    description: "applicationSubmittedShore",
  },
} as const satisfies Record<
  string,
  { art: "party" | "ship"; trigger: MessageKey; title: MessageKey; description?: MessageKey }
>;

function CelebrationButton({ of }: { of: keyof typeof CELEBRATIONS }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const sample: { art: "party" | "ship"; title: MessageKey; description?: MessageKey } =
    CELEBRATIONS[of];
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t(CELEBRATIONS[of].trigger)}
      </Button>
      {open && (
        <Celebration
          art={sample.art}
          title={t(sample.title)}
          description={sample.description && t(sample.description)}
          onDone={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** The real one covers the whole window, so the guideline draws its frame. */
function DrawnCelebration({ withAction }: { withAction?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="flex w-full flex-col items-center gap-3 rounded-surface border p-(--inset-surface) text-center">
      <EmptyArt kind="party" />
      <p className="type-page-title text-balance">{t("placeConfirmedSeeYou")}</p>
      {withAction && <Button>{t("projects")}</Button>}
    </div>
  );
}

export const CELEBRATION_DOC: ComponentDoc = {
  purpose: "dsDocCelebrationPurpose",
  usage: "dsDocCelebrationUsage",
  related: ["messages", "outcome-panel", "toast", "motion", "illustrations"],
  accessibility: "dsDocCelebrationA11y",
  preview: (
    <Preview>
      <CelebrationButton of="project" />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-6">
      <MatrixRow label="party">
        <CelebrationButton of="party" />
      </MatrixRow>
      <MatrixRow label="ship, description">
        <CelebrationButton of="application" />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropTitle"),
    prop("art", '"party" | "ship"', "dsPropEmptyStateArt", '"party"'),
    prop("description", "string", "dsPropCelebrationDescription"),
    requiredProp("onDone", "() => void", "dsPropCelebrationOnDone"),
  ],
  guidelines: [
    {
      do: { text: "dsDocCelebrationDo1", demo: <DrawnCelebration /> },
      dont: { text: "dsDocCelebrationDont1", demo: <DrawnCelebration withAction /> },
    },
  ],
};
