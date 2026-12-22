import { projectDescriptionField } from "@hackos/shared/forms";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/ssr/ArrowSquareOut";
import { FileIcon } from "@phosphor-icons/react/dist/ssr/File";
import ReactMarkdown from "react-markdown";
import { LinkifiedText } from "@/components/common/linkified-text";
import { Button } from "@/components/ui/button";
import { groupApplicationFields } from "@/lib/application-field-groups";
import { hasI18nText } from "@/lib/application-field-serialize";
import { textForDisplay } from "@/lib/challenges";
import { externalUrlHref } from "@/lib/external-url";
import type { NativeProject } from "@/lib/native-projects";
import { projectAssetUrl } from "@/lib/project-assets";
import { normalizeProjectMarkdown } from "@/lib/project-text";
import type { Language } from "@/lib/types";
import { ProjectCarousel } from "./project-carousel";
import { ProjectVideo } from "./project-video";

function ProjectText({ text, projectName }: { text: string; projectName: string }) {
  return (
    <div className="space-y-3 text-muted-foreground [&_p]:mb-3 [&_p:last-child]:mb-0 [&_h2]:mt-6 [&_h2]:font-semibold [&_h2]:text-foreground [&_h3]:mt-4 [&_h3]:font-medium [&_a]:underline [&_a]:text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5">
      <ReactMarkdown>{normalizeProjectMarkdown(text, projectName)}</ReactMarkdown>
    </div>
  );
}

/** H16: keeps the organizer's section order and hides unanswered questions. */
export function ProjectAnswers({
  project,
  language,
  descriptionLabel,
  omitFieldKeys = [],
}: {
  project: NativeProject;
  language: Language;
  descriptionLabel?: string;
  /** Answers the surrounding view already shows, so they are not repeated. */
  omitFieldKeys?: string[];
}) {
  const description = projectDescriptionField(project.template);
  const visible = project.template.filter((field) => {
    if (omitFieldKeys.includes(field.key)) return false;
    const value = project.responses[field.key];
    return (
      (value !== undefined &&
        value !== null &&
        value !== "" &&
        (!Array.isArray(value) || value.length > 0)) ||
      project.files?.some((file) => file.fieldKey === field.key)
    );
  });
  if (!visible.length && (description || !project.description)) return null;
  return (
    <div className="min-w-0 space-y-(--page-section-gap)">
      {!description && project.description && (
        <div className="min-w-0 space-y-2">
          {descriptionLabel && (
            <h2 className="type-meta font-medium text-muted-foreground">{descriptionLabel}</h2>
          )}
          <div className="text-sm leading-relaxed wrap-anywhere text-pretty">
            <ProjectText text={project.description} projectName={project.name} />
          </div>
        </div>
      )}
      {groupApplicationFields(visible, project.sections).map((group, index) => (
        <section
          key={group.section?.key ?? index}
          className={
            index > 0
              ? "min-w-0 space-y-(--page-section-gap) border-t border-border/60 pt-(--page-section-gap)"
              : "min-w-0 space-y-(--page-section-gap)"
          }
        >
          {group.section && (
            <h2 className="type-section-title">{textForDisplay(group.section.title, language)}</h2>
          )}
          {hasI18nText(group.section?.description) && (
            <LinkifiedText
              text={textForDisplay(group.section?.description, language)}
              className="mb-4 block text-sm text-muted-foreground"
            />
          )}
          <dl className="space-y-(--page-section-gap)">
            {group.fields.map((field) => {
              const value = project.responses[field.key];
              const label = textForDisplay(field.label, language);
              const files = project.files?.filter((file) => file.fieldKey === field.key) ?? [];
              const text = Array.isArray(value)
                ? value
                    .map(
                      (item) =>
                        textForDisplay(
                          field.options?.find((option) => option.value === item)?.label,
                          language,
                        ) || String(item),
                    )
                    .join(", ")
                : textForDisplay(
                    field.options?.find((option) => option.value === value)?.label,
                    language,
                  ) || String(value ?? "");
              const url = field.validation?.text_condition === "url" ? externalUrlHref(text) : null;
              const about = field.key === description?.key;
              return (
                <div key={field.key} className="min-w-0 space-y-2">
                  <dt className="type-meta font-medium text-balance text-muted-foreground">
                    {label}
                  </dt>
                  <dd className="min-w-0 text-sm leading-relaxed wrap-anywhere text-pretty">
                    {field.project_video ? (
                      <ProjectVideo value={value} title={label} />
                    ) : files.length ? (
                      <div className="space-y-3">
                        {files.some((file) => file.mimeType.startsWith("image/")) && (
                          <ProjectCarousel
                            fit="contain"
                            images={files.filter((file) => file.mimeType.startsWith("image/"))}
                          />
                        )}
                        <div className="flex flex-wrap gap-2">
                          {files
                            .filter((file) => !file.mimeType.startsWith("image/"))
                            .map((file) => (
                              <Button key={file.objectKey} asChild variant="outline">
                                <a
                                  href={projectAssetUrl(file.url)}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <FileIcon aria-hidden="true" />
                                  <span className="truncate">{file.fileName}</span>
                                  <ArrowSquareOutIcon aria-hidden="true" className="ml-auto" />
                                </a>
                              </Button>
                            ))}
                        </div>
                      </div>
                    ) : about ? (
                      <ProjectText text={text} projectName={project.name} />
                    ) : url ? (
                      <Button asChild variant="outline">
                        <a href={url} target="_blank" rel="noreferrer">
                          {label}
                          <ArrowSquareOutIcon aria-hidden="true" />
                        </a>
                      </Button>
                    ) : (
                      <LinkifiedText
                        text={text}
                        className="whitespace-pre-wrap text-muted-foreground"
                      />
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}
