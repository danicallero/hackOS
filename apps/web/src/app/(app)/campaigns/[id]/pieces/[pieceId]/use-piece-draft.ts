"use client";

import type {
  CampaignPieceContent,
  CampaignPieceDetail,
  CampaignPieceVariant,
  CampaignPieceVersion,
  CampaignRenderProblem,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useState } from "react";
import { sameContent } from "@/lib/campaign-pieces";

export type PieceInput = { language: Language; part: "field" | "image"; name: string };

const EMPTY_VARIANT: CampaignPieceVariant = { fields: {}, images: {} };

/** Where a problem is shown, and what gets the focus when the page takes the person to it. */
export const pieceInputId = ({ language, part, name }: PieceInput) =>
  `piece-${language}-${part}-${name}`;

/**
 * What the person is writing, over the version they started from. A newer version is taken only
 * while they have not changed anything; otherwise `conflict` is true and their text stays.
 */
export function usePieceDraft(latest: CampaignPieceVersion) {
  const [draft, setDraft] = useState({ base: latest, content: latest.content });
  const [problems, setProblems] = useState<CampaignRenderProblem[]>([]);
  const dirty = !sameContent(draft.content, draft.base.content);
  const isNewer = latest.number > draft.base.number;
  if (isNewer && (!dirty || sameContent(draft.content, latest.content))) {
    setDraft({ base: latest, content: latest.content });
  }

  function setVariant(language: Language, change: (own: CampaignPieceVariant) => typeof own) {
    setDraft(({ base, content }) => ({
      base,
      content: { ...content, [language]: change(content[language] ?? EMPTY_VARIANT) },
    }));
  }

  /** Null takes it out. The field decides the kind of value: a text, or the id of an image. */
  function setInput({ language, part, name }: PieceInput, value: string | number | null) {
    const kind = part === "field" ? "fields" : "images";
    setVariant(language, (own) => {
      const { [name]: _replaced, ...others } = own[kind] as Record<string, string | number>;
      return { ...own, [kind]: value === null ? others : { ...others, [name]: value } };
    });
    setProblems((current) =>
      current.filter(
        (problem) =>
          problem.language !== language || problem.part !== part || problem.name !== name,
      ),
    );
  }

  return {
    content: draft.content,
    dirty,
    conflict: isNewer && dirty,
    base: draft.base,
    problems,
    setProblems,
    setInput,
    addLanguage(language: Language, copied: CampaignPieceVariant = EMPTY_VARIANT) {
      setVariant(language, () => copied);
      setProblems((current) => current.filter((problem) => problem.language !== language));
    },
    removeLanguage(language: Language) {
      setDraft(({ base, content }) => ({
        base,
        content: { ...content, [language]: undefined },
      }));
      setProblems((current) => current.filter((problem) => problem.language !== language));
    },
    /** Starts again from any version; saving it still makes a new one on top of the latest. */
    startFrom(content: CampaignPieceContent) {
      setDraft({ base: latest, content });
      setProblems([]);
    },
    /** What was typed while the save was on its way stays as unsaved. */
    saved: ({ version }: CampaignPieceDetail) =>
      setDraft(({ content }) => ({ base: version, content })),
  };
}

export type PieceDraft = ReturnType<typeof usePieceDraft>;
