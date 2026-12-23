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

interface WritingRule {
  id: string;
  title: MessageKey;
  rule: MessageKey;
  why?: MessageKey;
  do: MessageKey;
  dont: MessageKey;
}

const RULES: readonly WritingRule[] = [
  {
    id: "voice",
    title: "dsWriteVoiceTitle",
    rule: "dsWriteVoice",
    why: "dsWriteVoiceWhy",
    do: "dsWriteVoiceDo",
    dont: "dsWriteVoiceDont",
  },
  {
    id: "tone",
    title: "dsWriteToneTitle",
    rule: "dsWriteTone",
    why: "dsWriteToneWhy",
    do: "dsWriteToneDo",
    dont: "dsWriteToneDont",
  },
  {
    id: "less",
    title: "dsWriteLessTitle",
    rule: "dsWriteLess",
    why: "dsWriteLessWhy",
    do: "dsWriteLessDo",
    dont: "dsWriteLessDont",
  },
  {
    id: "errors",
    title: "dsWriteErrorTitle",
    rule: "dsWriteError",
    why: "dsWriteErrorWhy",
    do: "dsWriteErrorDo",
    dont: "dsWriteErrorDont",
  },
  {
    id: "empty",
    title: "dsWriteEmptyTitle",
    rule: "dsWriteEmpty",
    why: "dsWriteEmptyWhy",
    do: "dsWriteEmptyDo",
    dont: "dsWriteEmptyDont",
  },
  {
    id: "confirmations",
    title: "dsWriteConfirmTitle",
    rule: "dsWriteConfirm",
    do: "dsWriteConfirmDo",
    dont: "dsWriteConfirmDont",
  },
  {
    id: "results",
    title: "dsWriteResultTitle",
    rule: "dsWriteResult",
    do: "dsWriteResultDo",
    dont: "dsWriteResultDont",
  },
  {
    id: "numbers",
    title: "dsWriteNumbersTitle",
    rule: "dsWriteNumbers",
    why: "dsWriteNumbersWhy",
    do: "dsWriteNumbersDo",
    dont: "dsWriteNumbersDont",
  },
  {
    id: "dates",
    title: "dsWriteDatesTitle",
    rule: "dsWriteDates",
    why: "dsWriteDatesWhy",
    do: "dsWriteDatesDo",
    dont: "dsWriteDatesDont",
  },
  {
    id: "people",
    title: "dsWritePeopleTitle",
    rule: "dsWritePeople",
    why: "dsWritePeopleWhy",
    do: "dsWritePeopleDo",
    dont: "dsWritePeopleDont",
  },
  {
    id: "signs",
    title: "dsWriteSignsTitle",
    rule: "dsWriteSigns",
    do: "dsWriteSignsDo",
    dont: "dsWriteSignsDont",
  },
];

const ELSEWHERE = [
  ["button#writing", "dsWriteMoreButtons"],
  ["messages", "dsWriteMoreMessages"],
] as const satisfies readonly (readonly [string, MessageKey])[];

export const WRITING_SECTIONS: readonly { id: string; title: MessageKey }[] = [
  { id: "words", title: "designSystemWordsTitle" },
  ...RULES.map(({ id, title }) => ({ id, title })),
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
      {RULES.map((item) => (
        <DocSection key={item.id} id={item.id} title={item.title}>
          <p className="max-w-prose text-pretty">{t(item.rule)}</p>
          {item.why && <p className="max-w-prose text-pretty">{t(item.why)}</p>}
          <DoDont items={[{ do: { text: item.do }, dont: { text: item.dont } }]} />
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
