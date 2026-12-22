"use client";

import { EmptyArt } from "@/components/common/empty-art";
import { useDrawingMotion } from "@/hooks/use-drawing-motion";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";

export function ProjectStatus({
  status,
  submittedAt,
  progress,
}: {
  status: NativeProject["submissionStatus"];
  submittedAt: NativeProject["submittedAt"];
  /** Required answers. */
  progress: { done: number; total: number };
}) {
  const { t, language } = useLocale();
  const drawing = useDrawingMotion();
  const shipped = status === "submitted";
  const detail = shipped
    ? submittedAt && formatEventDate(submittedAt, language, "dateTime")
    : progress.total > 0 && t("requiredAnswersProgress", progress);
  return (
    <div {...drawing} data-slot="project-status" className="pt-6 pb-2 text-center">
      <EmptyArt kind={shipped ? "ship" : "blocks"} className="mx-auto h-39 w-52" />
      <p className="pt-2 type-page-title">{t(shipped ? "projectShipped" : "dataStatusDraft")}</p>
      {detail && <p className="text-meta text-muted-foreground tabular-nums">{detail}</p>}
    </div>
  );
}
