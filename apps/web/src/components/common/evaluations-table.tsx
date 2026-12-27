"use client";

// H36, H46

import type { Question } from "@hackos/shared/questions";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { answerText } from "@/lib/attempt-review";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";

export interface EvaluationColumn {
  key: string | number;
  name: string;
  scores: Record<string, unknown>;
  notes: string | null;
  total: number | null;
  action?: React.ReactNode;
}

/** The same questions answered by several judges, one column each. */
export function EvaluationsTable({
  questions,
  evaluations,
}: {
  questions: Question[];
  evaluations: EvaluationColumn[];
}) {
  const { t, language } = useLocale();
  const row = (label: string, cell: (evaluation: EvaluationColumn) => React.ReactNode) => (
    <TableRow key={label}>
      <TableHead scope="row" className="h-auto py-2 whitespace-normal">
        {label}
      </TableHead>
      {evaluations.map((evaluation) => (
        <TableCell
          key={evaluation.key}
          className="h-auto min-w-28 py-2 align-top whitespace-pre-wrap tabular-nums wrap-anywhere"
        >
          {cell(evaluation) ?? (
            <span className="text-muted-foreground">{t("columnUnanswered")}</span>
          )}
        </TableCell>
      ))}
    </TableRow>
  );
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>
            <span className="sr-only">{t("criterion")}</span>
          </TableHead>
          {evaluations.map((evaluation) => (
            <TableHead key={evaluation.key} scope="col">
              <span className="flex items-center gap-2">
                {evaluation.name}
                {evaluation.action}
              </span>
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {questions.map((question) =>
          row(textForDisplay(question.label, language) || question.key, ({ scores }) =>
            answerText(question, scores[question.key], t, language),
          ),
        )}
        {evaluations.some(({ total }) => total !== null) &&
          row(t("scoreTotal"), ({ total }) => total)}
        {evaluations.some(({ notes }) => notes) && row(t("notesLabel"), ({ notes }) => notes)}
      </TableBody>
    </Table>
  );
}
