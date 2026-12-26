"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { TableCell, TableRow } from "@/components/ui/table";
import { DESIGN_SYSTEM_ENTRIES } from "@/lib/design-system-registry";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { DocSection, DoDont, entryName, TokenTable } from "./doc-kit";
import { designSystemHref } from "./samples";

const CHOICES = [
  ["dsMessageDone", ["toast"], "dsMessageDoneHow"],
  ["dsMessageUndo", ["toast"], "dsMessageUndoHow"],
  ["dsMessageActionFailed", ["contextual-error"], "dsMessageActionFailedHow"],
  ["dsMessageLoadFailed", ["load-failure"], "dsMessageLoadFailedHow"],
  ["dsMessageStale", ["stale-data-notice"], "dsMessageStaleHow"],
  ["dsMessageKnow", ["alert"], "dsMessageKnowHow"],
  ["dsMessageApp", ["shell-banner"], "dsMessageAppHow"],
  ["dsMessageConfirm", ["alert-modal", "inline-confirm"], "dsMessageConfirmHow"],
  ["dsMessageEmpty", ["empty-state"], "dsMessageEmptyHow"],
  ["dsMessageOutcome", ["outcome-panel", "celebration"], "dsMessageOutcomeHow"],
] as const satisfies readonly (readonly [MessageKey, readonly string[], MessageKey])[];

function Pieces({ ids }: { ids: readonly string[] }) {
  const { t } = useLocale();
  return (
    <ul className="space-y-1">
      {DESIGN_SYSTEM_ENTRIES.filter((entry) => ids.includes(entry.id)).map((entry) => (
        <li key={entry.id}>
          <Link href={designSystemHref(entry.id)} className="underline underline-offset-4">
            {entryName(entry, t)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Message({
  variant,
  title,
  body,
}: {
  variant: "warning" | "destructive";
  title: MessageKey;
  body?: MessageKey;
}) {
  const { t } = useLocale();
  return (
    <Alert variant={variant} role="none" title={t(title)}>
      {body && t(body)}
    </Alert>
  );
}

export function MessagesSpecimen(): ReactNode {
  const { t } = useLocale();
  return (
    <div className="space-y-8">
      <DocSection id="choose" title="dsMessagesChoose">
        <TokenTable columns={["dsMessagesColWhen", "dsMessagesColPiece", "dsMessagesColHow"]}>
          {CHOICES.map(([when, ids, how]) => (
            <TableRow key={when}>
              <TableCell className="min-w-40 align-top whitespace-normal">{t(when)}</TableCell>
              <TableCell className="align-top">
                <Pieces ids={ids} />
              </TableCell>
              <TableCell className="min-w-40 align-top whitespace-normal">{t(how)}</TableCell>
            </TableRow>
          ))}
        </TokenTable>
      </DocSection>
      <DocSection id="write" title="designSystemSecWriting">
        <DoDont
          items={[
            {
              rule: "dsRuleMessageTense",
              why: "dsRuleMessageTenseWhy",
              do: {
                text: "dsRuleMessageTenseDo",
                demo: (
                  <Message
                    variant="warning"
                    title="dsSampleClosingTitle"
                    body="dsSampleClosingBody"
                  />
                ),
              },
              dont: {
                text: "dsRuleMessageTenseDont",
                demo: <Message variant="warning" title="dsSampleClosingVague" />,
              },
            },
            {
              rule: "dsRuleMessageWayOut",
              why: "dsRuleMessageWayOutWhy",
              do: {
                text: "dsRuleMessageWayOutDo",
                demo: (
                  <Message
                    variant="destructive"
                    title="dsSampleUploadTitle"
                    body="dsSampleUploadBody"
                  />
                ),
              },
              dont: {
                text: "dsRuleMessageWayOutDont",
                demo: <Message variant="destructive" title="dsSampleUploadTitle" />,
              },
            },
          ]}
        />
      </DocSection>
    </div>
  );
}
