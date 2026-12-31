"use client";

import { offersPlaceLink } from "@hackos/shared/campaign-audience";
import type {
  Campaign,
  CampaignDeliveryDetail,
  CampaignDeliveryKind,
} from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useMemo, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { SegmentedControl } from "@/components/common/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Surface } from "@/components/ui/surface";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { contentOf, deliveriesApi, deliveryKey, deliveryListKey } from "@/lib/campaign-deliveries";
import { emailPage } from "@/lib/campaign-email-page";
import { outgoingApi, placeReminderKey } from "@/lib/campaign-outgoing";
import { postContentOf } from "@/lib/campaign-posts";
import { LANGS, languageName, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PostContent } from "./[id]/deliveries/[deliveryId]/post-content";
import { PostFiles } from "./[id]/deliveries/[deliveryId]/post-files";
import { fontsOf, useEmailPreview } from "./[id]/deliveries/[deliveryId]/use-email-preview";

/** The one that loads takes the room of what it becomes, so nothing moves. */
const FRAME_HEIGHT = "h-96";

/** The email hackOS writes to ask whoever has a place to give it back if they are not coming (H15). */
export function PlaceReminderPreview() {
  const { language: own } = useLocale();
  const [language, setLanguage] = useState<Language>(own);
  const resource = useServerResource(placeReminderKey(language), async (signal) => {
    const preview = await outgoingApi.placeReminder(language, signal);
    const fonts = await fontsOf(preview, signal);
    return { subject: preview.subject, page: emailPage(preview.html, "light", fonts) };
  });
  return (
    <div className="min-w-0 space-y-3">
      <Languages value={language} options={LANGS} onChange={setLanguage} />
      <p lang={language} className="type-subheading wrap-anywhere">
        {resource.data?.subject}
      </p>
      <EmailPage
        page={resource.data?.page ?? null}
        language={language}
        error={resource.error}
        onRetry={resource.reload}
      />
    </div>
  );
}

function Languages({
  value,
  options,
  onChange,
}: {
  value: Language;
  options: readonly Language[];
  onChange: (language: Language) => void;
}) {
  const { t } = useLocale();
  if (options.length < 2) return null;
  return (
    <SegmentedControl<Language>
      label={t("campaignPieceLanguages")}
      value={value}
      onValueChange={onChange}
      items={options.map((language) => ({ value: language, label: languageName(language) }))}
    />
  );
}

function EmailPage({
  page,
  language,
  error,
  onRetry,
}: {
  page: string | null;
  language: Language;
  error: unknown;
  onRetry: () => unknown;
}) {
  const { t } = useLocale();
  if (error !== null) {
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotPreviewCampaignEmail"))}
        error={error}
        onRetry={onRetry}
        retrying={false}
      />
    );
  }
  if (!page) return <Skeleton className={cn(FRAME_HEIGHT, "w-full rounded-surface")} />;
  return (
    <Surface padding="none" className="overflow-hidden bg-muted">
      <iframe
        title={t("campaignEmailPreviewOf", { language: languageName(language) })}
        // No permission at all: no scripts, no access to the session, no way out of the frame.
        sandbox=""
        referrerPolicy="no-referrer"
        srcDoc={page}
        className={cn(FRAME_HEIGHT, "block w-full border-0")}
      />
    </Surface>
  );
}

/** What creating from this template gives, before creating anything. */
export function TemplatePreview({
  kind,
  template,
}: {
  kind: CampaignDeliveryKind;
  /** Null when it starts blank. */
  template: Pick<Campaign, "id" | "name"> | null;
}) {
  const { t } = useLocale();
  if (!template) {
    return (
      <EmptyState
        inline
        art={kind === "email" ? "envelope" : "megaphone"}
        title={t("campaignNothingToPreview")}
        // Stacked on a phone, it only repeats the option chosen above.
        className="max-md:hidden"
      />
    );
  }
  return <Contents key={template.id} campaignId={template.id} kind={kind} />;
}

function Contents({ campaignId, kind }: { campaignId: number; kind: CampaignDeliveryKind }) {
  const { t } = useLocale();
  const list = useServerResource(deliveryListKey(campaignId, 0), (signal) =>
    deliveriesApi.list(campaignId, 0, signal),
  );
  const items = (list.data?.items ?? []).filter(({ status }) => status !== "canceled");
  const [chosen, setChosen] = useState<number | null>(null);
  const shownId = chosen ?? items.find((item) => item.kind === kind)?.id ?? null;
  const detail = useServerResource(
    deliveryKey(campaignId, shownId ?? 0),
    (signal) => deliveriesApi.get({ campaignId, id: shownId ?? 0 }, signal),
    { enabled: shownId !== null },
  );
  const error = list.error ?? detail.error;
  if (error !== null) {
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadCampaignTemplates"))}
        error={error}
        onRetry={() => (list.error ? list.reload() : detail.reload())}
        retrying={list.loading || detail.loading}
      />
    );
  }
  return (
    <div className="min-w-0 space-y-3">
      {items.length > 1 && (
        <>
          <p aria-hidden="true" className="text-sm text-muted-foreground">
            {t("campaignTemplateHas", { count: items.length })}
          </p>
          <SegmentedControl
            label={t("campaignTemplateHas", { count: items.length })}
            value={String(shownId)}
            onValueChange={(next) => setChosen(Number(next))}
            items={items.map(({ id, name }) => ({ value: String(id), label: name }))}
          />
        </>
      )}
      {!detail.data ? (
        <Skeleton className={cn(FRAME_HEIGHT, "w-full rounded-surface")} />
      ) : detail.data.kind === "email" ? (
        <Email key={detail.data.id} delivery={detail.data} />
      ) : (
        <Post delivery={detail.data} />
      )}
    </div>
  );
}

function Email({ delivery }: { delivery: CampaignDeliveryDetail }) {
  const { t, language: own } = useLocale();
  const { email, files, audience } = contentOf(delivery);
  const written = LANGS.filter((language) => email[language]);
  const [chosen, setChosen] = useState<Language | null>(null);
  const language = chosen ?? (email[own] ? own : (written[0] ?? own));
  const content = email[language];
  const { preview, error, retry } = useEmailPreview(delivery, {
    language,
    content: content?.body.trim() ? content : null,
    files,
    placeLink: offersPlaceLink(audience),
  });
  const page = useMemo(
    () => preview && emailPage(preview.page.html, "light", preview.images),
    [preview],
  );
  if (!content?.body.trim()) {
    return <EmptyState inline art="envelope" title={t("campaignEmailNothingToPreview")} />;
  }
  return (
    <>
      <Languages value={language} options={written} onChange={setChosen} />
      <p lang={language} className="type-subheading wrap-anywhere">
        {content.subject}
      </p>
      <EmailPage page={page} language={language} error={error} onRetry={retry} />
    </>
  );
}

function Post({ delivery }: { delivery: CampaignDeliveryDetail }) {
  const { t } = useLocale();
  const { post, files } = postContentOf(delivery);
  if (!post && files.length === 0) {
    return <EmptyState inline art="megaphone" title={t("campaignPostEmpty")} />;
  }
  return (
    <div className="space-y-4">
      {post && <PostContent post={post} />}
      <PostFiles campaignId={delivery.campaignId} post={post} files={files} problems={[]} />
    </div>
  );
}
