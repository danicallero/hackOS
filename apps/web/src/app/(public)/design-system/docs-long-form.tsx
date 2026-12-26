"use client";

import { type ReactNode, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { DraftSubmitBar } from "@/components/common/draft-submit-bar";
import { FormColumns, SectionProgress } from "@/components/common/form-columns";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { SaveState } from "@/lib/save-state";
import { Field } from "./doc-field";
import { type ComponentDoc, MatrixRow, Preview, prop, requiredProp } from "./doc-kit";

const FORM_SECTIONS = [
  { id: "identity", title: "surfaceIdentity", field: "name", done: 1 },
  { id: "repository", title: "surfaceRepository", field: "email", done: 0 },
] as const satisfies readonly { id: string; title: MessageKey; field: MessageKey; done: number }[];

function LongForm({ scope, aside }: { scope: string; aside?: ReactNode }) {
  const { t } = useLocale();
  return (
    <FormColumns
      aside={aside}
      index={FORM_SECTIONS.map(({ id, title, done }) => ({
        anchor: `${scope}-${id}`,
        title: t(title),
        indicator: <SectionProgress done={done} total={1} invalid={false} />,
      }))}
    >
      {FORM_SECTIONS.map(({ id, title, field }) => (
        <div key={id} id={`${scope}-${id}`} tabIndex={-1} className="outline-none">
          <PageSection prominent title={t(title)}>
            <Field label={t(field)}>{(props) => <Input {...props} />}</Field>
          </PageSection>
        </div>
      ))}
    </FormColumns>
  );
}

function DeadlineAside() {
  const { t } = useLocale();
  return (
    <div className="w-full">
      <LongForm
        scope="form-columns-aside"
        aside={
          <PageSection prominent title={t("colCloses")}>
            <p>{t("dsSampleDeadline")}</p>
          </PageSection>
        }
      />
    </div>
  );
}

function IndexSample({ marked = false }: { marked?: boolean }) {
  const { t } = useLocale();
  return (
    <ul className="w-full max-w-60 text-sm">
      {FORM_SECTIONS.map(({ id, title, done }) => (
        <li key={id} className="flex min-h-control items-center gap-2">
          <span className="min-w-0 flex-1">{t(title)}</span>
          {marked && <SectionProgress done={done} total={1} invalid={false} />}
        </li>
      ))}
    </ul>
  );
}

function ProgressSample({ done, invalid = false }: { done: number; invalid?: boolean }) {
  const { t } = useLocale();
  return (
    <p className="flex w-full max-w-60 items-center gap-2 text-sm">
      <span className="min-w-0 flex-1">{t("surfaceIdentity")}</span>
      <SectionProgress done={done} total={3} invalid={invalid} />
    </p>
  );
}

export const FORM_COLUMNS_DOC: ComponentDoc = {
  purpose: "dsDocFormColumnsPurpose",
  usage: "dsDocFormColumnsUsage",
  related: ["draft-submit-bar", "form", "page-section", "page-layout"],
  accessibility: "dsDocFormColumnsA11y",
  preview: (
    <Preview className="block">
      <LongForm scope="form-columns" />
    </Preview>
  ),
  playground: (values) => (
    <ProgressSample
      done={Number(values["SectionProgress done"])}
      invalid={values["SectionProgress invalid"] === true}
    />
  ),
  variantNotes: [
    {
      label: "aside",
      title: "dsVariantFormAside",
      text: "dsVariantFormAsideText",
      demo: <DeadlineAside />,
    },
  ],
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label="done < total">
        <ProgressSample done={1} />
      </MatrixRow>
      <MatrixRow label="done = total">
        <ProgressSample done={3} />
      </MatrixRow>
      <MatrixRow label="invalid">
        <ProgressSample done={2} invalid />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("index", "{ anchor, title, indicator? }[]", "dsPropFormColumnsIndex"),
    prop("aside", "ReactNode", "dsPropFormColumnsAside"),
    requiredProp("children", "ReactNode", "dsPropFormColumnsChildren"),
    {
      ...requiredProp("SectionProgress done", "number", "dsPropSectionProgressDone"),
      values: ["0", "1", "2", "3"],
    },
    requiredProp("SectionProgress total", "number", "dsPropSectionProgressTotal"),
    requiredProp("SectionProgress invalid", "boolean", "dsPropSectionProgressInvalid"),
  ],
  guidelines: [
    {
      rule: "dsRuleIndexMarks",
      why: "dsRuleIndexMarksWhy",
      do: { text: "dsDocFormColumnsDo1", demo: <IndexSample marked /> },
      dont: { text: "dsRuleIndexMarksDont", demo: <IndexSample /> },
    },
  ],
};

function DraftBar({
  saveState = "unsaved",
  done = 2,
  canSubmit = true,
  onlySave = false,
}: {
  saveState?: SaveState;
  done?: number;
  canSubmit?: boolean;
  onlySave?: boolean;
}) {
  const { t } = useLocale();
  const [state, setState] = useState(saveState);
  return (
    <DraftSubmitBar
      saveState={state}
      saving={false}
      submitting={false}
      disabled={false}
      canSubmit={canSubmit}
      progress={{ done, total: 4 }}
      submitLabel={t("submitApplication")}
      onSave={() => setState("saved")}
      onSubmit={onlySave ? undefined : () => setState("saved")}
    />
  );
}

function WrappedBar() {
  const { t } = useLocale();
  return (
    <ActionGroup className="max-w-80 border-t py-4">
      <Button type="button">{t("submitApplication")}</Button>
      <Button type="button" variant="outline">
        {t("saveDraft")}
      </Button>
      <span className="w-full text-muted-foreground type-label">{t("unsavedChanges")}</span>
    </ActionGroup>
  );
}

export const DRAFT_SUBMIT_BAR_DOC: ComponentDoc = {
  purpose: "dsDocDraftSubmitBarPurpose",
  usage: "dsDocDraftSubmitBarUsage",
  related: ["form-columns", "contextual-save-bar", "save-status", "submit-button", "progress"],
  accessibility: "dsDocDraftSubmitBarA11y",
  preview: (
    <Preview className="block">
      <DraftBar />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-6">
      <MatrixRow label='saveState="error"'>
        <DraftBar saveState="error" />
      </MatrixRow>
      <MatrixRow label="canSubmit={false}">
        <DraftBar canSubmit={false} />
      </MatrixRow>
      <MatrixRow label="onSubmit={undefined}">
        <DraftBar onlySave />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("saveState", '"saved" | "saving" | "unsaved" | "error"', "dsPropDraftBarState"),
    requiredProp("saving", "boolean", "dsPropDraftBarSaving"),
    requiredProp("submitting", "boolean", "dsPropDraftBarSubmitting"),
    requiredProp("disabled", "boolean", "dsPropDraftBarDisabled"),
    requiredProp("canSubmit", "boolean", "dsPropDraftBarCanSubmit"),
    requiredProp("progress", "{ done, total }", "dsPropDraftBarProgress"),
    requiredProp("submitLabel", "string", "dsPropDraftBarSubmitLabel"),
    prop("onSubmit", "() => void", "dsPropDraftBarSubmit"),
    requiredProp("onSave", "() => void", "dsPropDraftBarSave"),
    prop("error", "ReactNode", "dsPropDraftBarError"),
    prop("children", "ReactNode", "dsPropDraftBarChildren"),
  ],
  guidelines: [
    {
      do: { text: "dsDocDraftSubmitBarDo1", demo: <DraftBar /> },
      dont: { text: "dsDocDraftSubmitBarDont1", demo: <DraftBar canSubmit={false} done={4} /> },
    },
    {
      rule: "dsRuleBarOneRow",
      why: "dsRuleBarOneRowWhy",
      do: {
        text: "dsRuleBarOneRowDo",
        demo: (
          <div className="w-full max-w-80">
            <DraftBar />
          </div>
        ),
      },
      dont: { text: "dsRuleBarOneRowDont", demo: <WrappedBar /> },
    },
  ],
};
