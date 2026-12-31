"use client";

import type {
  CampaignDeliveryKind,
  CampaignStarter,
  CampaignSummary,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { SegmentedControl } from "@/components/common/segmented-control";
import { SkeletonRows } from "@/components/common/skeletons";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import { useMounted } from "@/hooks/use-mounted";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, storeDelivery } from "@/lib/campaign-deliveries";
import { outgoingApi } from "@/lib/campaign-outgoing";
import { campaignsApi, storeCampaign, templateChoicesKey } from "@/lib/campaigns";
import { formatEventDate } from "@/lib/datetime";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import { dayToUtc } from "@/lib/typed-date";
import { PlaceReminderPreview, TemplatePreview } from "./template-preview";
import { STARTER_NAME, useStarters } from "./use-starters";

const BLANK = "blank";
const PLACE_REMINDER = "place_reminder";
const UNTITLED: Record<CampaignDeliveryKind, MessageKey> = {
  email: "campaignUntitledEmail",
  social: "campaignUntitledPost",
};
const templateValue = (id: number) => `template:${id}`;
const starterValue = (starter: CampaignStarter) => `starter:${starter}`;

const hasKind = ({ emails, posts }: CampaignSummary, kind: CampaignDeliveryKind) =>
  (kind === "email" ? emails : posts) > 0;

/** #1420: the only way to create an email or a post, from nothing or from what is on the right. */
export function CreateDialog({
  day,
  open,
  onOpenChange,
}: {
  /** The day of the calendar it is created on. */
  day?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, language } = useLocale();
  const router = useRouter();
  const mounted = useMounted();
  const formId = useId();
  const canRemind = useCan(CAPABILITIES.APPLICATIONS_REVIEW);
  const [kind, setKind] = useState<CampaignDeliveryKind>("email");
  const [start, setStart] = useState<string>(BLANK);
  const [failure, setFailure] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  // Two Enter presses can both arrive before the button renders as disabled.
  const running = useRef(false);
  const templates = useServerResource(
    templateChoicesKey,
    (signal) => campaignsApi.templateChoices(signal),
    { enabled: open },
  );
  const starters = useStarters(open);
  const offered = (templates.data?.items ?? []).filter((template) => hasKind(template, kind));
  const chosen = offered.find(({ id }) => templateValue(id) === start);

  function changeKind(next: CampaignDeliveryKind) {
    setKind(next);
    setStart(BLANK);
    setFailure(null);
  }

  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setFailure(null);
    try {
      await task();
    } catch (error) {
      setFailure(error);
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  function close() {
    onOpenChange(false);
    setStart(BLANK);
    setFailure(null);
  }

  /** hackOS writes it for this edition the first time somebody looks at it. */
  const prepare = (starter: CampaignStarter) =>
    run(async () => {
      const template = await campaignsApi.addStarter(starter);
      storeCampaign(template);
      await Promise.all([templates.reload(), starters.reload()]);
      setStart(templateValue(template.id));
    });

  function choose(value: string) {
    const starter = starters.left.find((ready) => starterValue(ready) === value);
    if (starter) void prepare(starter);
    else setStart(value);
  }

  const createBlank = async () => {
    const delivery = await outgoingApi.create({
      ...{ kind, plannedOn: day },
      name: t(start === PLACE_REMINDER ? "campaignPlaceReminderName" : UNTITLED[kind]),
      ...(start === PLACE_REMINDER && { startFrom: PLACE_REMINDER }),
    });
    storeDelivery(delivery);
    close();
    if (mounted.current) router.push(`/campaigns/${delivery.campaignId}/deliveries/${delivery.id}`);
  };

  async function createFrom({ id, name }: CampaignSummary) {
    const copy = await campaignsApi.copy(id, { name, isTemplate: false, plannedOn: day });
    storeCampaign(copy);
    const { items, total } = await deliveriesApi.list(copy.id, 0);
    close();
    if (total === 1 && mounted.current) {
      router.push(`/campaigns/${copy.id}/deliveries/${items[0].id}`);
      return;
    }
    toast.success(t("campaignCreatedSeveral", { count: total }), { compactTitle: t("create") });
  }

  const options: { value: string; label: string }[] = [
    { value: BLANK, label: t("campaignStartBlank") },
    ...(kind === "email" && canRemind
      ? [{ value: PLACE_REMINDER, label: t("newCampaignPlaceReminder") }]
      : []),
    ...offered.map(({ id, name }) => ({ value: templateValue(id), label: name })),
    ...(kind === "email"
      ? starters.left.map((starter) => ({
          value: starterValue(starter),
          label: t(STARTER_NAME[starter]),
        }))
      : []),
  ];
  const loadError = templates.error ?? starters.error;

  return (
    <Modal
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : close())}
      pending={pending}
      size="xl"
      title={
        day
          ? t("campaignCreateOn", {
              date: formatEventDate(dayToUtc(day), language, "dateLong", "UTC"),
            })
          : t("create")
      }
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={close}>
            {t("cancel")}
          </Button>
          <SubmitButton form={formId} pending={pending}>
            {t("create")}
          </SubmitButton>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => (chosen ? createFrom(chosen) : createBlank()));
        }}
      >
        {failure !== null && (
          <ContextualError
            message={apiErrorText(
              failure,
              t,
              t(kind === "email" ? "couldNotCreateCampaignEmail" : "couldNotCreateCampaignPost"),
            )}
          />
        )}
        {loadError !== null && (
          <ContextualError
            message={apiErrorText(loadError, t, t("couldNotLoadCampaignTemplates"))}
            error={loadError}
            onRetry={() => Promise.all([templates.reload(), starters.reload()])}
            retrying={templates.loading}
          />
        )}
        <SegmentedControl<CampaignDeliveryKind>
          label={t("campaignOutgoingKind")}
          value={kind}
          onValueChange={changeKind}
          disabled={pending}
          items={[
            { value: "email", label: t("campaignDeliveryEmail") },
            { value: "social", label: t("campaignDeliverySocial") },
          ]}
        />
        <div className="grid items-start gap-4 md:min-h-[32rem] md:grid-cols-[16rem_minmax(0,1fr)]">
          <div className="min-w-0 space-y-2">
            <RadioGroup<string>
              label={t("campaignStartFrom")}
              variant="card"
              value={start}
              disabled={pending}
              onValueChange={choose}
            >
              {options.map(({ value, label }) => (
                <RadioOption key={value} value={value} label={label} />
              ))}
            </RadioGroup>
            {templates.loading && <SkeletonRows compact rows={2} />}
          </div>
          {start === PLACE_REMINDER ? (
            <PlaceReminderPreview />
          ) : (
            <TemplatePreview kind={kind} template={chosen ?? null} />
          )}
        </div>
      </form>
    </Modal>
  );
}
