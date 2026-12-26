import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/ssr/ArrowSquareOut";
import { GithubLogoIcon } from "@phosphor-icons/react/dist/ssr/GithubLogo";
import { LinkIcon } from "@phosphor-icons/react/dist/ssr/Link";
import { NewTabNote } from "@/components/ui/new-tab-note";
import type { TemplateField } from "@/lib/applications";
import { textForDisplay } from "@/lib/challenges";
import { externalUrlHref } from "@/lib/external-url";
import type { NativeProject } from "@/lib/native-projects";
import type { Language } from "@/lib/types";

const isLink = (field: TemplateField) =>
  !field.project_video && (field.judging_link || field.validation?.text_condition === "url");

/** H16: the answers that are only a link, which read as links beside the text. */
export function projectLinkAnswers(project: NativeProject, language: Language) {
  return project.template.filter(isLink).flatMap((field) => {
    const href = externalUrlHref(String(project.responses[field.key] ?? ""));
    return href ? [{ key: field.key, label: textForDisplay(field.label, language), href }] : [];
  });
}

export function ProjectLinks({ links }: { links: { label: string; href: string }[] }) {
  return (
    <ul className="divide-y divide-border">
      {links.map(({ label, href }) => {
        const host = new URL(href).hostname.replace(/^www\./, "");
        const Icon = host === "github.com" ? GithubLogoIcon : LinkIcon;
        return (
          <li key={href} className="list-row">
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="row-target group flex min-h-12 items-center gap-3 py-2 text-sm"
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium wrap-anywhere">{label}</span>
                <span className="type-meta block truncate">{host}</span>
              </span>
              <ArrowSquareOutIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
              />
              <NewTabNote />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
