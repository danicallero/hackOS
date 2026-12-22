import type { Language } from "@hackos/shared/locale";
import { editedLanguages, recordEdit, type TextEdit } from "@hackos/shared/translation";
import { useState } from "react";
import type { ReviewText } from "@/lib/translations";

export interface TextEdits {
  mark: (key: string, language: Language, from: string, to: string) => void;
  of: (text: ReviewText) => Language[];
  clear: (keys: string[]) => void;
}

/** What the writer changed in a form, so its translation starts from there. */
export function useTextEdits(): TextEdits {
  const [edits, setEdits] = useState<TextEdit[]>([]);
  return {
    mark: (key, language, from, to) =>
      setEdits((current) => recordEdit(current, { key, language, from, to })),
    of: (text) => editedLanguages(edits, text.key, text.values),
    clear: (keys) => setEdits((current) => current.filter((edit) => !keys.includes(edit.key))),
  };
}
