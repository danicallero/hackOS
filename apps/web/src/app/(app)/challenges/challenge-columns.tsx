import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import Link from "next/link";
import { InlineTextCell } from "@/components/common/editable-cells";
import type { SheetColumn, SheetRow } from "@/components/common/sponsor-sheet/types";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { asI18n, type Challenge, i18nWithEnglishFallback, textForDisplay } from "@/lib/challenges";
import type { MessageKey, Translate } from "@/lib/i18n";
import type { Language } from "@/lib/types";

export type ChallengeRow = SheetRow &
  Pick<
    Challenge,
    "title" | "title_i18n" | "description" | "description_i18n" | "prizes" | "observations"
  > & {
    /** Absent on another company's challenge (H71). */
    visibility?: Challenge["visibility"];
    available_from: string | null;
  };

export type ChallengeDraft = {
  enterpriseId: number;
  title: string;
  observations: string;
};

export type ChallengePatch = {
  titleI18n?: ReturnType<typeof i18nWithEnglishFallback>;
  observations?: string;
};

export const challengeTitle = (row: ChallengeRow, language: Language) =>
  textForDisplay(row.title_i18n ?? row.title, language);

/**
 * A title typed in one cell: it replaces every language while the title has never
 * been translated, and only the reader's language once it has.
 */
export function retitled(row: ChallengeRow, language: Language, title: string) {
  const texts = asI18n(row.title_i18n ?? row.title, textForDisplay(row.title));
  const untranslated = [texts.es, texts.gl].every((text) => !text || text === texts.en);
  return i18nWithEnglishFallback(
    untranslated ? { en: title, es: title, gl: title } : { ...texts, [language]: title },
  );
}

export function challengeColumns({
  t,
  language,
  canEditPublished,
  save,
}: {
  t: Translate;
  language: Language;
  /** Sponsor representatives cannot change a visible challenge's public content (H44). */
  canEditPublished: boolean;
  save: (row: ChallengeRow, patch: ChallengePatch) => Promise<void>;
}): SheetColumn<ChallengeRow, ChallengeDraft>[] {
  const saved = async (row: ChallengeRow, patch: ChallengePatch) => {
    await save(row, patch);
    return true;
  };
  const editor = (grid: string, row: ChallengeRow) => ({
    grid,
    errorMessage: t("sponsorPageSaveError"),
    errorTitle: challengeTitle(row, language),
  });

  const title = (row: ChallengeRow, writable: boolean, grid: string) =>
    writable && (canEditPublished || row.visibility !== "visible") ? (
      <InlineTextCell
        {...editor(grid, row)}
        multiline
        maxLength={500}
        className="py-1 font-medium"
        fieldLabel={t("colChallenge")}
        value={challengeTitle(row, language)}
        onSave={async (next) => {
          const value = next.trim();
          return !value || value === challengeTitle(row, language)
            ? true
            : saved(row, { titleI18n: retitled(row, language, value) });
        }}
      />
    ) : (
      <span className="block py-1 font-medium">{challengeTitle(row, language)}</span>
    );

  const description = (row: ChallengeRow) => textForDisplay(row.description, language);

  /** Long or translated values are edited in the full editor. */
  const inEditor = (
    row: ChallengeRow,
    writable: boolean,
    field: MessageKey,
    content: React.ReactNode,
  ) =>
    writable ? (
      <Link
        href={`/challenges/${row.id}`}
        aria-label={t("sheetEditField", {
          field: t(field),
          name: challengeTitle(row, language),
        })}
        className="button-interaction hover:bg-muted -mx-1 block min-h-6 rounded px-1 py-1"
      >
        {content}
      </Link>
    ) : (
      <div className="py-1">{content}</div>
    );

  return [
    {
      id: "title",
      label: t("colChallenge"),
      width: "w-[34%]",
      cell: (row, { writable, grid }) => (
        <>
          {title(row, writable, grid)}
          {description(row) && (
            <p className="text-muted-foreground type-meta line-clamp-3">{description(row)}</p>
          )}
        </>
      ),
      detail: (row, { writable, grid }) => (
        <>
          {title(row, writable, grid)}
          {description(row) && <p className="py-1 whitespace-pre-wrap">{description(row)}</p>}
        </>
      ),
      draft: ({ draft, patch, onKeyDown, autoFocusId }) => (
        <Input
          size="sm"
          autoFocus
          id={autoFocusId}
          maxLength={500}
          aria-label={t("colChallenge")}
          placeholder={t("colChallenge")}
          value={draft.title}
          onKeyDown={onKeyDown}
          onChange={(event) => patch({ title: event.target.value })}
        />
      ),
    },
    {
      id: "observations",
      label: t("challengeObservations"),
      width: "w-[30%]",
      cell: (row, { writable, grid }) =>
        writable ? (
          <InlineTextCell
            {...editor(grid, row)}
            multiline
            maxLength={5000}
            className="py-1"
            fieldLabel={t("challengeObservations")}
            value={row.observations ?? ""}
            onSave={async (next) =>
              next === (row.observations ?? "") ? true : saved(row, { observations: next })
            }
          />
        ) : (
          <span className="block py-1 whitespace-pre-wrap">{row.observations || "—"}</span>
        ),
      draft: ({ draft, patch, onKeyDown }) => (
        <Textarea
          rows={1}
          maxLength={5000}
          className="min-h-[var(--control-height-compact)] py-1"
          aria-label={t("challengeObservations")}
          placeholder={t("challengeObservations")}
          value={draft.observations}
          onKeyDown={onKeyDown}
          onChange={(event) => patch({ observations: event.target.value })}
        />
      ),
    },
    {
      id: "prizes",
      label: t("colPrizes"),
      cell: (row, { writable }) =>
        inEditor(
          row,
          writable,
          "colPrizes",
          row.prizes?.length ? (
            <ul>
              {row.prizes.map((prize, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: prizes carry no id and may share a name
                <li key={index}>{prize.name}</li>
              ))}
            </ul>
          ) : (
            "—"
          ),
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
                    className="row-link inline-flex items-center gap-1.5"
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
        ) : (
          <span className="block py-1">—</span>
        ),
    },
  ];
}
