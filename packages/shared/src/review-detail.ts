import type { ScoringMode } from "./judging-scores.js";
import type { LocalizedRoom } from "./localized-text.js";
import type { Question } from "./questions.js";

/** H46 */
export interface ReviewDetail<Title = string> {
  entryId: number;
  status: string;
  calledAt: string | null;
  presentationStartedAt: string | null;
  completedAt: string | null;
  challenge: {
    id: number;
    title: Title;
    appliedChallenges: Array<{ id: number; title: string }>;
    criteria: Question[];
  };
  room: (LocalizedRoom & { id: number }) | null;
  project: {
    id: number;
    name: string;
    description: string;
    githubUrl: string | null;
    demoUrl: string | null;
    members: Array<{ id: number | null; name: string; email: string | null }>;
  };
  review: {
    status: "draft" | "submitted" | null;
    scores: Record<string, unknown>;
    notes: string | null;
    total: number | null;
    updatedAt: string | null;
  };
  scoring: ScoringMode;
  sheets: Array<{
    id: number;
    /** Null for a shared sheet and for a judge without an account. */
    judge: { id: number; name: string } | null;
    shared: boolean;
    complete: boolean;
    scores: Record<string, unknown>;
    notes: string | null;
    updatedAt: string;
  }>;
  versions: Array<{
    id: number;
    authorName: string;
    changedFields: string[];
    createdAt: string;
  }>;
}
