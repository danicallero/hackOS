"use client";

import { useEffect, useRef } from "react";
import { EmptyArt } from "@/components/common/empty-art";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";

const SETTLE_MS = 400;

/** H20: the drawing plays once when it appears, and again for as long as a mouse stays on it. */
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
  const root = useRef<HTMLDivElement>(null);
  const motion = useRef<Animation[]>([]);
  useEffect(() => {
    // Finished animations are no longer listed, so they are kept from the start.
    motion.current = root.current?.getAnimations?.({ subtree: true }) ?? [];
  }, []);

  function play() {
    for (const animation of motion.current) {
      animation.effect?.updateTiming({ iterations: Number.POSITIVE_INFINITY });
      if (animation.playState !== "running") animation.play();
    }
  }
  function settle() {
    const poses = motion.current.map((animation) => {
      const target = (animation.effect as KeyframeEffect).target as Element;
      const { transform, translate, rotate } = getComputedStyle(target);
      return { target, pose: { transform, translate, rotate } };
    });
    for (const animation of motion.current) animation.cancel();
    const rest = { transform: "none", translate: "none", rotate: "none" };
    for (const { target, pose } of poses)
      target.animate([pose, rest], { duration: SETTLE_MS, easing: "cubic-bezier(0, 0, 0.58, 1)" });
  }

  const shipped = status === "submitted";
  const detail = shipped
    ? submittedAt && formatEventDate(submittedAt, language, "dateTime")
    : progress.total > 0 && t("requiredAnswersProgress", progress);
  return (
    <div
      ref={root}
      data-slot="project-status"
      className="pt-6 pb-2 text-center"
      onPointerEnter={(event) => event.pointerType === "mouse" && play()}
      onPointerLeave={(event) => event.pointerType === "mouse" && settle()}
    >
      <EmptyArt kind={shipped ? "ship" : "blocks"} className="mx-auto h-39 w-52" />
      <p className="pt-2 type-page-title">{t(shipped ? "projectShipped" : "dataStatusDraft")}</p>
      {detail && <p className="text-meta text-muted-foreground tabular-nums">{detail}</p>}
    </div>
  );
}
