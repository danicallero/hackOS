import type { ContentType } from "@hackos/shared/translation";
import type { Queryable } from "../db/pool.js";

/** Named fields holding `{es, gl, en}` texts at any depth. */
export type LocalizedContent = Record<string, unknown>;

export interface LocalizedRecord {
  id: string;
  label: string;
  content: LocalizedContent;
}

/**
 * H50: how a module lists its multilingual texts and saves reviewed translations. Each module
 * keeps its own SQL, locks, audit and broadcasts.
 */
export interface LocalizedContentSource {
  type: ContentType;
  /** The stored source language is the author's account language, not a choice. */
  detectSource?: boolean;
  /** The module drops a language with only some of its texts. */
  completeLanguages?: boolean;
  /** A singleton that only describes the current edition. */
  currentEditionOnly?: boolean;
  list(db: Queryable, actorId: number): Promise<LocalizedRecord[]>;
  /** `change` runs on the locked content and throws when it no longer applies. */
  edit(
    actorId: number,
    id: string,
    change: (content: LocalizedContent) => LocalizedContent,
  ): Promise<void>;
}
