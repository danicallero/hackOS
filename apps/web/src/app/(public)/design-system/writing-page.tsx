"use client";

import Link from "next/link";
import { TableCell, TableRow } from "@/components/ui/table";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { DocSection, DoDont, TokenTable } from "./doc-kit";
import { designSystemHref } from "./samples";

const WORDS = [
  ["dsWordSchedule", "dsWordScheduleUse", "dsWordScheduleAvoid"],
  ["dsWordHours", "dsWordHoursUse", "dsWordHoursAvoid"],
  ["dsWordContacts", "dsWordContactsUse", "dsWordContactsAvoid"],
  ["dsWordOrganisation", "dsWordOrganisationUse", "dsWordOrganisationAvoid"],
  ["dsWordStaff", "dsWordStaffUse", "dsWordStaffAvoid"],
  ["dsWordAdministration", "dsWordAdministrationUse", "dsWordAdministrationAvoid"],
  ["dsWordEmail", "dsWordEmailUse", "dsWordEmailAvoid"],
] as const satisfies readonly (readonly [MessageKey, MessageKey, MessageKey])[];

type WritingRule = readonly [
  id: string,
  title: MessageKey,
  rule: MessageKey,
  right: MessageKey,
  wrong: MessageKey,
  why?: MessageKey,
];

const RULES: readonly WritingRule[] = [
  [
    "voice",
    "dsWriteVoiceTitle",
    "dsWriteVoice",
    "dsWriteVoiceDo",
    "dsWriteVoiceDont",
    "dsWriteVoiceWhy",
  ],
  ["tone", "dsWriteToneTitle", "dsWriteTone", "dsWriteToneDo", "dsWriteToneDont", "dsWriteToneWhy"],
  ["less", "dsWriteLessTitle", "dsWriteLess", "dsWriteLessDo", "dsWriteLessDont", "dsWriteLessWhy"],
  [
    "errors",
    "dsWriteErrorTitle",
    "dsWriteError",
    "dsWriteErrorDo",
    "dsWriteErrorDont",
    "dsWriteErrorWhy",
  ],
  [
    "empty",
    "dsWriteEmptyTitle",
    "dsWriteEmpty",
    "dsWriteEmptyDo",
    "dsWriteEmptyDont",
    "dsWriteEmptyWhy",
  ],
  [
    "confirmations",
    "dsWriteConfirmTitle",
    "dsWriteConfirm",
    "dsWriteConfirmDo",
    "dsWriteConfirmDont",
  ],
  ["results", "dsWriteResultTitle", "dsWriteResult", "dsWriteResultDo", "dsWriteResultDont"],
  [
    "numbers",
    "dsWriteNumbersTitle",
    "dsWriteNumbers",
    "dsWriteNumbersDo",
    "dsWriteNumbersDont",
    "dsWriteNumbersWhy",
  ],
  [
    "dates",
    "dsWriteDatesTitle",
    "dsWriteDates",
    "dsWriteDatesDo",
    "dsWriteDatesDont",
    "dsWriteDatesWhy",
  ],
  [
    "people",
    "dsWritePeopleTitle",
    "dsWritePeople",
    "dsWritePeopleDo",
    "dsWritePeopleDont",
    "dsWritePeopleWhy",
  ],
  ["signs", "dsWriteSignsTitle", "dsWriteSigns", "dsWriteSignsDo", "dsWriteSignsDont"],
];

const ELSEWHERE = [
  ["button#writing", "dsWriteMoreButtons"],
  ["messages", "dsWriteMoreMessages"],
] as const satisfies readonly (readonly [string, MessageKey])[];

export const WRITING_SECTIONS: readonly { id: string; title: MessageKey }[] = [
  { id: "words", title: "designSystemWordsTitle" },
  ...RULES.map(([id, title]) => ({ id, title })),
  { id: "access", title: "designSystemWordsAccessTitle" },
  { id: "elsewhere", title: "dsWriteMoreTitle" },
];

export function WritingPage() {
  const { t } = useLocale();
  return (
    <div className="space-y-8">
      <DocSection id="words" title="designSystemWordsTitle">
        <TokenTable columns={["dsWordsColWord", "dsWordsColUse", "dsWordsColAvoid"]}>
          {WORDS.map(([word, use, avoid]) => (
            <TableRow key={word}>
              <TableCell className="align-top font-medium">{t(word)}</TableCell>
              <TableCell className="align-top whitespace-normal">{t(use)}</TableCell>
              <TableCell className="align-top whitespace-normal">{t(avoid)}</TableCell>
            </TableRow>
          ))}
        </TokenTable>
      </DocSection>
      {RULES.map(([id, title, rule, right, wrong, why]) => (
        <DocSection key={id} id={id} title={title}>
          <p className="max-w-prose text-pretty">{t(rule)}</p>
          {why && <p className="max-w-prose text-pretty">{t(why)}</p>}
          <DoDont items={[{ do: { text: right }, dont: { text: wrong } }]} />
        </DocSection>
      ))}
      <DocSection id="access" title="designSystemWordsAccessTitle">
        <DoDont
          items={[{ do: { text: "dsWordsAccessDo" }, dont: { text: "dsWordsAccessDont" } }]}
        />
      </DocSection>
      <DocSection id="elsewhere" title="dsWriteMoreTitle">
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {ELSEWHERE.map(([target, label]) => (
            <li key={target}>
              <Link href={designSystemHref(target)} className="underline underline-offset-4">
                {t(label)}
              </Link>
            </li>
          ))}
        </ul>
      </DocSection>
    </div>
  );
}
