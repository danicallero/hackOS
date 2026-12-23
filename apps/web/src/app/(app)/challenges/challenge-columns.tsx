import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { ROW_META } from "@/components/common/data-table";
import type { SheetColumn, SheetRow } from "@/components/common/sponsor-sheet/types";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type Challenge, textForDisplay } from "@/lib/challenges";
import type { Translate } from "@/lib/i18n";
import type { Language } from "@/lib/types";

export type ChallengeRow = SheetRow &
  Pick<
    Challenge,
    "title" | "title_i18n" | "description" | "description_i18n" | "prizes" | "observations"
  > & {
    /** H71 */
    visibility?: Challenge["visibility"];
    available_from: string | null;
  };

export type ChallengeDraft = {
  enterpriseId: number;
  title: string;
  observations: string;
};

export const challengeTitle = (row: ChallengeRow, language: Language) =>
  textForDisplay(row.title_i18n ?? row.title, language);

export function challengeColumns({
  t,
  language,
}: {
  t: Translate;
  language: Language;
}): SheetColumn<ChallengeRow, ChallengeDraft>[] {
  const description = (row: ChallengeRow) => textForDisplay(row.description, language);
  const title = (row: ChallengeRow) => (
    <span className="block truncate type-row-title">{challengeTitle(row, language)}</span>
  );

  return [
    {
      id: "title",
      label: t("colChallenge"),
      width: "w-[34%]",
      name: true,
      cell: (row) => (
        <>
          {title(row)}
          {description(row) && <span {...ROW_META}>{description(row)}</span>}
        </>
      ),
      detail: (row) => (
        <div className="py-1">
          {title(row)}
          {description(row) && <p className="whitespace-pre-wrap">{description(row)}</p>}
        </div>
      ),
      draft: ({ draft, patch, onKeyDown, autoFocusId, nameProps }) => (
        <Input
          {...nameProps}
          autoFocus
          id={autoFocusId}
          maxLength={500}
          aria-label={t("colChallenge")}
          placeholder={`${t("colChallenge")} *`}
          value={draft.title}
          onKeyDown={onKeyDown}
          onChange={(event) => patch({ title: event.target.value })}
        />
      ),
    },
    {
      id: "prizes",
      label: t("colPrizes"),
      attribute: (row) => row.prizes?.map((prize) => prize.name).join(", ") || null,
      cell: (row) => (
        <span className="block truncate">{row.prizes?.map((prize) => prize.name).join(", ")}</span>
      ),
      detail: (row) =>
        row.prizes?.length ? (
          <ul className="py-1">
            {row.prizes.map((prize, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: prizes carry no id and may share a name
              <li key={index}>
                {prize.link ? (
                  <a
                    href={prize.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="row-link inline-flex items-center gap-(--space-related)"
                  >
                    {prize.name}
                    <ArrowSquareOutIcon aria-hidden="true" className="size-4 shrink-0" />
                  </a>
                ) : (
                  prize.name
                )}
              </li>
            ))}
          </ul>
        ) : null,
    },
    {
      id: "observations",
      label: t("challengeObservations"),
      width: "w-[30%]",
      attribute: (row) => row.observations || null,
      cell: (row) => <span className="block truncate">{row.observations}</span>,
      detail: (row) => <p className="py-1 whitespace-pre-wrap">{row.observations}</p>,
      draft: ({ draft, patch, onKeyDown }) => (
        <Textarea
          rows={3}
          maxLength={5000}
          aria-label={t("challengeObservations")}
          placeholder={t("challengeObservations")}
          value={draft.observations}
          onKeyDown={onKeyDown}
          onChange={(event) => patch({ observations: event.target.value })}
        />
      ),
    },
  ];
}
