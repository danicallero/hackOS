"use client";

import { useState } from "react";
import {
  answersMoveLabel,
  MergeDialog,
  type MergeRequest,
  MergeSelectionButton,
  type MergeValue,
} from "@/components/common/merge-dialog";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { type ComponentDoc, MatrixRow, Preview, requiredProp } from "./doc-kit";
import { DrawnDialog } from "./overlay-samples";

const VALUES: MergeValue[] = [
  { id: 1, name: "Universidade da Coruña", usage: 214 },
  { id: 2, name: "UDC", usage: 27 },
  { id: 3, name: "Univ. da Coruña", usage: 8 },
  { id: 4, name: "Universidade de Vigo", usage: 96 },
];

function MergeDemo({ from }: { from: "selection" | "row" }) {
  const { t } = useLocale();
  const [request, setRequest] = useState<MergeRequest | null>(null);
  return (
    <>
      {from === "selection" ? (
        <MergeSelectionButton onClick={() => setRequest({ ids: [1, 2, 3] })} />
      ) : (
        <Button variant="outline" onClick={() => setRequest({ ids: [2] })}>
          {t("mergeWith")}
        </Button>
      )}
      <MergeDialog
        request={request}
        onClose={() => setRequest(null)}
        values={VALUES}
        title={(count) => t("mergeUniversitiesTitle", { count })}
        usageLabel={(value) => t("answersCount", { count: value.usage })}
        moveLabel={(sources, target) => answersMoveLabel(t, sources, target)}
        errorMessage={t("couldNotMergeUniversities")}
        onMerge={async () => {
          toast.success(t("universitiesMerged"), { compactTitle: t("mergeAction") });
        }}
      />
    </>
  );
}

function DrawnMerge({ usage = false }: { usage?: boolean }) {
  const { t } = useLocale();
  const [kept, ...others] = VALUES.slice(0, 3);
  return (
    <DrawnDialog
      title={t("mergeUniversitiesTitle", { count: 3 })}
      description={t("mergeWhichStays")}
      confirm={t("mergeAction")}
    >
      <ul className="space-y-2 text-sm">
        {[kept, ...others].map((value) => (
          <li key={value.id} className="flex justify-between gap-4">
            {value.name}
            {usage && (
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {t("answersCount", { count: value.usage })}
              </span>
            )}
          </li>
        ))}
      </ul>
      {usage && <p className="text-sm">{answersMoveLabel(t, others, kept)}</p>}
    </DrawnDialog>
  );
}

export const MERGE_DIALOG_DOC: ComponentDoc = {
  purpose: "dsDocMergeDialogPurpose",
  usage: "dsDocMergeDialogUsage",
  related: ["alert-modal", "list-toolbar", "data-table", "radio-group", "entity-combobox"],
  accessibility: "dsDocMergeDialogA11y",
  preview: (
    <Preview>
      <MergeDemo from="selection" />
    </Preview>
  ),
  variantNotes: [
    { label: "ids: [1, 2, 3]", text: "dsDocMergeDialogSelection" },
    { label: "ids: [2]", text: "dsDocMergeDialogRow" },
  ],
  variants: (
    <Preview>
      <MatrixRow label="ids: [1, 2, 3]">
        <MergeDemo from="selection" />
      </MatrixRow>
      <MatrixRow label="ids: [2]">
        <MergeDemo from="row" />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("request", "{ ids: number[] } | null", "dsPropMergeRequest"),
    requiredProp("onClose", "() => void", "dsPropMergeOnClose"),
    requiredProp("values", "{ id, name, usage }[]", "dsPropMergeValues"),
    requiredProp("title", "(count: number) => string", "dsPropMergeTitle"),
    requiredProp("usageLabel", "(value) => string", "dsPropMergeUsageLabel"),
    requiredProp("moveLabel", "(sources, target) => string", "dsPropMergeMoveLabel"),
    requiredProp("errorMessage", "string", "dsPropMergeErrorMessage"),
    requiredProp("onMerge", "(target, sources) => Promise<unknown>", "dsPropMergeOnMerge"),
  ],
  guidelines: [
    {
      do: { text: "dsDocMergeDialogDo1", demo: <DrawnMerge usage /> },
      dont: { text: "dsDocMergeDialogDont1", demo: <DrawnMerge /> },
    },
  ],
};
