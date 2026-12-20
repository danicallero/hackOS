"use client";

// Project form editor (H19), behind the Projects gear. Gated by PROJECTS_EDIT.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ContextualError } from "@/components/common/contextual-error";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { QuestionsCard } from "@/components/forms/questions-card";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { nativeProjects } from "@/lib/native-projects";

export function ProjectFormSection({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const {
    data: definition,
    error,
    reload,
  } = useServerResource(["project-form"], nativeProjects.definition);
  useLiveReload(domainScope(SSE_TOPICS.PROJECTS), [EVENTS.DOMAIN_CHANGED], reload);
  if (error) {
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadProject"))}
        onRetry={reload}
      />
    );
  }
  if (!definition)
    return (
      <SkeletonRegion>
        <SkeletonSection>
          <SkeletonRows rows={4} meta />
        </SkeletonSection>
      </SkeletonRegion>
    );
  return (
    <QuestionsCard
      form={{ id: 1, name: t("projects"), ...definition }}
      onSaved={async () => reload()}
      onDirtyChange={onDirtyChange}
      saveDefinition={({ template, sections, library_deletions }) =>
        nativeProjects.saveDefinition({ template, sections, library_deletions })
      }
    />
  );
}
