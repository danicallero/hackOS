"use client";

import { campaignEmailPurpose } from "@hackos/shared/campaign-audience";
import type { CampaignDelivery, CampaignEmailContent } from "@hackos/shared/campaigns";
import { EMAIL_CONTENT_LENGTH } from "@hackos/shared/email-content";
import type { Language } from "@hackos/shared/locale";
import { DesktopIcon } from "@phosphor-icons/react/dist/csr/Desktop";
import { DeviceMobileIcon } from "@phosphor-icons/react/dist/csr/DeviceMobile";
import { MoonIcon } from "@phosphor-icons/react/dist/csr/Moon";
import { SunIcon } from "@phosphor-icons/react/dist/csr/Sun";
import { TextAlignLeftIcon } from "@phosphor-icons/react/dist/csr/TextAlignLeft";
import { type ReactNode, useMemo, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageSection } from "@/components/common/page-section";
import { SegmentedControl } from "@/components/common/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface, surfaceVariants } from "@/components/ui/surface";
import { useIsMobile } from "@/hooks/use-mobile";
import { apiErrorText } from "@/lib/api-error-text";
import type { EmailDraftContent } from "@/lib/campaign-deliveries";
import { type EmailScheme, emailPage } from "@/lib/campaign-email-page";
import { languageName, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { EmailWarnings } from "./email-warnings";
import { type LoadedPreview, useEmailPreview } from "./use-email-preview";

type View = "phone" | "desktop" | "text";

const FRAME_WIDTH = { phone: "w-[375px] max-w-full", desktop: "w-full min-w-[640px]" } as const;

const canPreview = (content: CampaignEmailContent | undefined) =>
  content !== undefined &&
  content.body.trim() !== "" &&
  content.body.length <= EMAIL_CONTENT_LENGTH[content.format];

export function EmailPreview({
  delivery,
  draft,
  language,
  action,
}: {
  delivery: CampaignDelivery;
  draft: EmailDraftContent;
  language: Language;
  action?: ReactNode;
}) {
  const { t } = useLocale();
  const isPhone = useIsMobile();
  const [chosenView, setView] = useState<View | null>(null);
  const [scheme, setScheme] = useState<EmailScheme>("light");
  const view = chosenView ?? (isPhone ? "phone" : "desktop");
  const content = draft.email[language];
  const { preview, updating, error, retry } = useEmailPreview(delivery, {
    language,
    content: content && canPreview(content) ? content : null,
    files: draft.files,
    purpose: campaignEmailPurpose(draft.audience),
  });

  return (
    <PageSection prominent title={t("campaignEmailPreview")} action={action}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl<View>
            label={t("campaignEmailPreviewAs")}
            value={view}
            onValueChange={setView}
            items={[
              { value: "phone", label: t("campaignEmailPhone"), icon: DeviceMobileIcon },
              { value: "desktop", label: t("campaignEmailDesktop"), icon: DesktopIcon },
              { value: "text", label: t("campaignEmailText"), icon: TextAlignLeftIcon },
            ]}
          />
          {view !== "text" && (
            <SegmentedControl<EmailScheme>
              label={t("campaignEmailColors")}
              value={scheme}
              onValueChange={setScheme}
              items={[
                { value: "light", label: t("light"), icon: SunIcon },
                { value: "dark", label: t("dark"), icon: MoonIcon },
              ]}
            />
          )}
          <p role="status" className="text-sm text-muted-foreground">
            {updating && preview && t("campaignEmailUpdating")}
          </p>
        </div>
        {scheme === "dark" && view !== "text" && (
          <p className="text-sm text-muted-foreground text-pretty">{t("campaignEmailDarkHint")}</p>
        )}
        {error !== null && (
          <ContextualError
            message={apiErrorText(error, t, t("couldNotPreviewCampaignEmail"))}
            error={error}
            onRetry={retry}
            // A retry hides this message until it fails again.
            retrying={false}
          />
        )}
        {preview ? (
          <Loaded
            preview={preview}
            view={view}
            scheme={scheme}
            title={t("campaignEmailPreviewOf", { language: languageName(language) })}
          />
        ) : updating ? (
          <Skeleton className="h-[640px] w-full rounded-surface" />
        ) : (
          error === null && (
            <EmptyState inline art="envelope" title={t("campaignEmailNothingToPreview")} />
          )
        )}
      </div>
    </PageSection>
  );
}

function Loaded({
  preview: { page, images, failures },
  view,
  scheme,
  title,
}: {
  preview: LoadedPreview;
  view: View;
  scheme: EmailScheme;
  title: string;
}) {
  const { t } = useLocale();
  const document = useMemo(() => emailPage(page.html, scheme, images), [page, scheme, images]);
  return (
    <>
      <EmailWarnings warnings={page.warnings} />
      {failures.map(({ assetId, error }) => (
        <ContextualError
          key={assetId}
          message={apiErrorText(error, t, t("couldNotLoadCampaignFile"))}
        />
      ))}
      {view === "text" ? (
        <pre
          lang={page.language}
          className={cn(
            surfaceVariants({ padding: "compact" }),
            "font-mono text-sm whitespace-pre-wrap wrap-anywhere",
          )}
        >
          {page.text}
        </pre>
      ) : (
        <Surface padding="none" className="overflow-x-auto bg-muted">
          <iframe
            title={title}
            // No permission at all: no scripts, no access to the session, no way out of the frame.
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={document}
            className={cn("mx-auto block h-[640px] border-0", FRAME_WIDTH[view])}
          />
        </Surface>
      )}
    </>
  );
}
