"use client";

import ReactMarkdown from "react-markdown";
import { LegalPage } from "@/components/legal/legal-page";
import { NewTabNote } from "@/components/ui/new-tab-note";
import { useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";

export type LegalDocumentCopy = {
  title: string;
  description: string;
  updatedAt: string;
  body: string;
};

export function LocalizedLegalDocument({ copy }: { copy: Record<Language, LegalDocumentCopy> }) {
  const { language } = useLocale();
  const document = copy[language];

  return (
    <>
      <title>{`${document.title} | hackOS`}</title>
      <LegalPage
        title={document.title}
        description={document.description}
        updatedAt={document.updatedAt}
      >
        <div className="type-prose space-y-4 text-pretty [&_a]:underline [&_a]:underline-offset-4 [&_li]:pl-1 [&_ol]:ml-5 [&_ol]:list-decimal [&_ol]:space-y-2 [&_p]:my-4 [&_ul]:ml-5 [&_ul]:list-disc [&_ul]:space-y-2">
          <ReactMarkdown
            components={{
              h2: ({ children }) => (
                <h2 className="type-section-title !mt-10 !mb-2 text-balance">{children}</h2>
              ),
              h3: ({ children }) => (
                <h3 className="!mt-6 !mb-2 font-medium text-balance">{children}</h3>
              ),
              a: ({ href, children }) => {
                const external = href?.startsWith("http");
                return (
                  <a
                    href={href}
                    rel={external ? "noreferrer" : undefined}
                    target={external ? "_blank" : undefined}
                  >
                    {children}
                    {external && <NewTabNote />}
                  </a>
                );
              },
            }}
          >
            {document.body}
          </ReactMarkdown>
        </div>
      </LegalPage>
    </>
  );
}
