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
  room: { id: number; name: string; location: string | null } | null;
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
    updatedAt: string | null;
  };
  versions: Array<{
    id: number;
    authorName: string;
    changedFields: string[];
    createdAt: string;
  }>;
}
