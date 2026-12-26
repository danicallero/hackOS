"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { EmptyState } from "@/components/common/empty-state";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { useLocale } from "@/lib/i18n";
import { ProjectDescription } from "./project-description";

type ProjectLinks = {
  demoUrl?: string | null;
  githubUrl?: string | null;
};

/** H20 */
export function ProjectDescriptionLinks({
  projectName,
  description,
  links,
}: {
  projectName: string;
  description?: string | null;
  links: ProjectLinks;
}) {
  const { t } = useLocale();
  const externalLinks = [
    { label: t("demoUrlLabel"), href: links.demoUrl },
    { label: t("githubUrlLabel"), href: links.githubUrl },
  ].filter((link): link is { label: string; href: string } => Boolean(link.href));

  return (
    <div className="space-y-3">
      {description && (
        <div className="max-w-prose">
          <ProjectDescription text={description} projectName={projectName} />
        </div>
      )}
      {externalLinks.length > 0 ? (
        <div className="flex flex-wrap gap-x-(--space-within-section) gap-y-3">
          {externalLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-(--space-related) text-sm underline underline-offset-4 decoration-muted-foreground/50 hover:decoration-foreground focus-outline"
            >
              {link.label}
              <ArrowSquareOutIcon aria-hidden="true" className="size-4" />
              <NewTabNote />
            </a>
          ))}
        </div>
      ) : (
        <EmptyState art="folder" inline title={t("noLinksProject")} />
      )}
    </div>
  );
}
