"use client";

import { campaignTemplateExample } from "@hackos/shared/campaign-template-examples";
import type { CampaignTemplateSpec } from "@hackos/shared/campaign-templates";
import type {
  CampaignCompany,
  CampaignPieceDetail,
  CampaignPieceVariant,
  CampaignPieceVersion,
  CampaignRenderProblem,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useState } from "react";
import { type PieceWork, sameWork } from "@/lib/campaign-pieces";
import { LANGS } from "@/lib/i18n";
import { useLanguageUndo } from "../../use-language-undo";

export type PieceInput = { language: Language; part: "field" | "image"; name: string };

const EMPTY_VARIANT: CampaignPieceVariant = { fields: {}, images: {} };

/** Where a problem is shown, and what gets the focus when the page takes the person to it. */
export const pieceInputId = ({ language, part, name }: PieceInput) =>
  `piece-${language}-${part}-${name}`;

/** As many steps back as anybody goes, without keeping a whole afternoon of them. */
const MAX_STEPS = 100;

interface Draft {
  base: CampaignPieceVersion;
  now: PieceWork;
  past: PieceWork[];
  future: PieceWork[];
  /** Changes in a row with the same one are undone together, such as the letters of a text. */
  step: string | null;
  round: number;
}

const workOf = ({ content, design }: PieceWork): PieceWork => ({
  content,
  ...(design && { design }),
});
const started = (base: CampaignPieceVersion, work: PieceWork, round: number): Draft => ({
  ...{ base, now: workOf(work), past: [], future: [], step: null, round },
});

function changed(draft: Draft, change: (work: PieceWork) => PieceWork, step: string | null): Draft {
  const now = change(draft.now);
  if (now === draft.now) return draft;
  const goesOn = step !== null && step === draft.step;
  const past = goesOn ? draft.past : [...draft.past, draft.now].slice(-MAX_STEPS);
  return { ...draft, now, past, future: [], step };
}

/**
 * What the person is writing, over the version they started from. A newer version is taken only
 * while they have not changed anything; otherwise `conflict` is true and their text stays.
 */
export function usePieceDraft(latest: CampaignPieceVersion) {
  const [draft, setDraft] = useState(() => started(latest, latest, 0));
  const languageUndo = useLanguageUndo();
  const [problems, setProblems] = useState<CampaignRenderProblem[]>([]);
  const { content, design } = draft.now;
  const dirty = !sameWork(draft.now, draft.base);
  const isNewer = latest.number > draft.base.number;
  if (isNewer && (!dirty || sameWork(draft.now, latest))) {
    setDraft(started(latest, latest, draft.round));
    setProblems([]);
  }

  const change = (update: (work: PieceWork) => PieceWork, step: string | null = null) =>
    setDraft((current) => changed(current, update, step));

  function setVariant(
    language: Language,
    update: (own: CampaignPieceVariant) => typeof own,
    step?: string,
  ) {
    change(
      (work) => ({
        ...work,
        content: {
          ...work.content,
          [language]: update(work.content[language] ?? EMPTY_VARIANT),
        },
      }),
      step,
    );
  }

  /** Null takes it out. The field decides the kind of value: a text, or the id of an image. */
  function setInput(input: PieceInput, value: string | number | null) {
    const { language, part, name } = input;
    const kind = part === "field" ? "fields" : "images";
    setVariant(
      language,
      (own) => {
        const { [name]: _replaced, ...others } = own[kind] as Record<string, string | number>;
        return { ...own, [kind]: value === null ? others : { ...others, [name]: value } };
      },
      pieceInputId(input),
    );
    setProblems((current) =>
      current.filter(
        (problem) =>
          problem.language !== language || problem.part !== part || problem.name !== name,
      ),
    );
  }

  /** The logos of one language all at once: from the campaign's images or from Empresas (#2207). */
  function setLogos(
    language: Language,
    names: readonly string[],
    { images, companies }: Pick<CampaignPieceVariant, "images" | "companies">,
  ) {
    setVariant(language, ({ companies: _replaced, ...own }) => ({
      ...own,
      images: {
        ...Object.fromEntries(Object.entries(own.images).filter(([name]) => !names.includes(name))),
        ...images,
      },
      ...(companies && { companies }),
    }));
    setProblems((current) =>
      current.filter(
        ({ language: other, part, name }) =>
          other !== language || part !== "image" || name === null || !names.includes(name),
      ),
    );
  }

  /**
   * #2207: the one company of a piece is the same in every language, so choosing it once is enough.
   * It writes its name and a headline where nobody has written others.
   */
  function setCompany(
    language: Language,
    { id: templateId, companies: place }: CampaignTemplateSpec,
    company: CampaignCompany,
    known: readonly CampaignCompany[],
  ) {
    const nameField = place?.nameField;
    const [previous] = content[language]?.companies ?? [];
    const nameOf = (id: number | undefined) =>
      known.find(({ enterpriseId }) => enterpriseId === id)?.name;
    const follows = ({ companies, images }: CampaignPieceVariant) =>
      !place?.images.some((name) => images[name] !== undefined) &&
      (companies?.[0] === undefined || companies[0] === previous);
    const changedIn = LANGS.filter((lang) => {
      const own = content[lang];
      return own && (lang === language || follows(own));
    });
    change((work) => {
      const next = { ...work.content };
      for (const lang of changedIn) {
        const own = next[lang];
        if (!own) continue;
        const { headline } = campaignTemplateExample(templateId, lang);
        const fields = { ...own.fields };
        if (
          nameField &&
          [undefined, "", nameOf(own.companies?.[0])].includes(fields[nameField]?.trim())
        ) {
          fields[nameField] = company.name;
        }
        if (nameField && headline && !fields.headline?.trim()) fields.headline = headline;
        next[lang] = { ...own, fields, companies: [company.enterpriseId] };
      }
      return { ...work, content: next };
    });
    const solved = [...(place?.images ?? []), ...(nameField ? [nameField, "headline"] : [])];
    setProblems((current) =>
      current.filter(
        ({ language: other, name, reason }) =>
          !changedIn.includes(other) || reason !== "missing" || !solved.includes(name ?? ""),
      ),
    );
  }

  return {
    content,
    design,
    dirty,
    change,
    undo:
      draft.past.length === 0
        ? null
        : () =>
            setDraft(({ now, past, future, ...rest }) => ({
              ...{ ...rest, now: past.at(-1) ?? now, past: past.slice(0, -1) },
              ...{ future: past.length > 0 ? [now, ...future] : future, step: null },
            })),
    redo:
      draft.future.length === 0
        ? null
        : () =>
            setDraft(({ now, past, future, ...rest }) => ({
              ...{ ...rest, now: future[0] ?? now, future: future.slice(1) },
              ...{ past: future.length > 0 ? [...past, now] : past, step: null },
            })),
    conflict: isNewer && dirty,
    base: draft.base,
    /** Another one each time the text starts again, so nothing half done goes into it. */
    round: draft.round,
    problems,
    setProblems,
    setInput,
    setLogos,
    setCompany,
    addLanguage(language: Language, copied: CampaignPieceVariant = EMPTY_VARIANT) {
      languageUndo.forget();
      setVariant(language, () => copied);
      setProblems((current) => current.filter((problem) => problem.language !== language));
    },
    removeLanguage(language: Language) {
      const own = content[language];
      if (!own) return;
      change((work) => ({ ...work, content: { ...work.content, [language]: undefined } }));
      setProblems((current) => current.filter((problem) => problem.language !== language));
      languageUndo.offer(language, () =>
        change((work) => ({
          ...work,
          content: { ...work.content, [language]: work.content[language] ?? own },
        })),
      );
    },
    /** Starts again from any version; saving it still makes a new one on top of the latest. */
    startFrom(work: PieceWork) {
      languageUndo.forget();
      setDraft(({ round }) => started(latest, work, round + 1));
      setProblems([]);
    },
    /** What was typed while the save was on its way stays as unsaved. */
    saved: ({ version }: CampaignPieceDetail) =>
      setDraft((current) => ({ ...current, base: version })),
  };
}

export type PieceDraft = ReturnType<typeof usePieceDraft>;
