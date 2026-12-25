"use client";

import { useState } from "react";
import { LibraryDuplicates } from "@/components/common/library-duplicates";
import {
  answersMoveLabel,
  MergeDialog,
  MergeSelectionButton,
} from "@/components/common/merge-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import type { MergeRequest, MergeValue } from "@/lib/library-merge";
import { toast } from "@/lib/toast";
import { type ComponentDoc, MatrixRow, Preview, prop, requiredProp } from "./doc-kit";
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

const GROUPS = [
  [1, 2, 3],
  [2, 4],
];

function SuggestedGroups({ count, onReview = () => {} }: { count: number; onReview?: () => void }) {
  return (
    <LibraryDuplicates
      listed
      duplicates={{
        loading: false,
        error: null,
        reload: async () => ({ error: null }),
        count,
        open: onReview,
      }}
    />
  );
}

function ReviewDemo() {
  const { t } = useLocale();
  const [groups, setGroups] = useState(GROUPS);
  const [position, setPosition] = useState<number | null>(null);
  const [requests] = useState(
    () => new Map(GROUPS.map((ids) => [ids, { ids, suggested: true } satisfies MergeRequest])),
  );
  const current = position === null ? undefined : groups[Math.min(position, groups.length - 1)];
  const settle = async () => setGroups(groups.filter((group) => group !== current));
  return (
    <div className="w-full">
      <SuggestedGroups count={groups.length} onReview={() => setPosition(0)} />
      <MergeDialog
        request={(current && requests.get(current)) ?? null}
        review={
          current && {
            position: groups.indexOf(current),
            total: groups.length,
            onMove: setPosition,
            onDismiss: settle,
          }
        }
        onClose={() => setPosition(null)}
        values={VALUES}
        title={(count) => t("mergeUniversitiesTitle", { count })}
        usageLabel={(value) => t("answersCount", { count: value.usage })}
        moveLabel={(sources, target) => answersMoveLabel(t, sources, target)}
        errorMessage={t("couldNotMergeUniversities")}
        onMerge={settle}
      />
    </div>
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

function MergedByItself() {
  const { t } = useLocale();
  return (
    <div inert className="w-full max-w-xs">
      <Alert variant="success">{t("universitiesMerged")}</Alert>
    </div>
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
    { label: "suggested", text: "dsDocMergeDialogReview" },
  ],
  variants: (
    <Preview>
      <MatrixRow label="ids: [1, 2, 3]">
        <MergeDemo from="selection" />
      </MatrixRow>
      <MatrixRow label="ids: [2]">
        <MergeDemo from="row" />
      </MatrixRow>
      <MatrixRow label="suggested">
        <ReviewDemo />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("request", "{ ids: number[]; suggested?: boolean } | null", "dsPropMergeRequest"),
    requiredProp("onClose", "() => void", "dsPropMergeOnClose"),
    requiredProp("values", "{ id, name, usage }[]", "dsPropMergeValues"),
    requiredProp("title", "(count: number) => string", "dsPropMergeTitle"),
    requiredProp("usageLabel", "(value) => string", "dsPropMergeUsageLabel"),
    requiredProp("moveLabel", "(sources, target) => string", "dsPropMergeMoveLabel"),
    requiredProp("errorMessage", "string", "dsPropMergeErrorMessage"),
    requiredProp("onMerge", "(target, sources) => Promise<unknown>", "dsPropMergeOnMerge"),
    prop("review", "{ position, total, onMove, onDismiss }", "dsPropMergeReview"),
  ],
  guidelines: [
    {
      do: { text: "dsDocMergeDialogDo1", demo: <DrawnMerge usage /> },
      dont: { text: "dsDocMergeDialogDont1", demo: <DrawnMerge /> },
    },
    {
      do: {
        text: "dsDocMergeDialogDo2",
        demo: (
          <div inert className="w-full max-w-xs">
            <SuggestedGroups count={2} />
          </div>
        ),
      },
      dont: { text: "dsDocMergeDialogDont2", demo: <MergedByItself /> },
    },
  ],
};
