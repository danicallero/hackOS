"use client";

import type { I18nText, Question } from "@hackos/shared/questions";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/csr/ArrowRight";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ContextualError } from "@/components/common/contextual-error";
import { DurationInput } from "@/components/common/duration-input";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { InfoHint } from "@/components/common/info-hint";
import { PublicationFormFields } from "@/components/common/publication-form-fields";
import {
  JudgingPanelBuilder,
  MultilingualInput,
  normalizePrizes,
  normalizeQuestions,
  PrizeBuilder,
} from "@/components/common/questionnaire-builder";
import { SaveStatus } from "@/components/common/save-status";
import { SectionCard } from "@/components/common/section-card";
import { Spinner } from "@/components/common/spinner";
import { SubmitButton } from "@/components/common/submit-button";
import { TabBar } from "@/components/common/tab-bar";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText, errorText } from "@/lib/api-error-text";
import { type Challenge, i18nWithEnglishFallback, type Prize } from "@/lib/challenges";
import { fromDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import { enterprisesResource, fetchListResource } from "@/lib/list-resources";
import { toast } from "@/lib/toast";
import { useUrlTab } from "@/lib/url-tab";

const STEPS = ["basics", "prizes", "judging", "publish"] as const;

const optionalPositiveInt = z
  .string()
  .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) > 0), "Must be a positive number");

const createSchema = z.object({
  enterpriseId: z.string().min(1, "Required"),
  targetSeconds: optionalPositiveInt,
  maxInWaitingArea: optionalPositiveInt,
  visibility: z.enum(["visible", "hidden"]),
  availableFrom: z.string(),
  mandatory: z.boolean(),
});
type CreateValues = z.infer<typeof createSchema>;

type EnterpriseSummary = { id: number; name: string };

export function NewChallengeForm({ onCreated }: { onCreated: (challenge: Challenge) => void }) {
  const { t } = useLocale();
  const { tab: step, setTab: setStep } = useUrlTab({ values: STEPS, defaultValue: "basics" });
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [titleI18n, setTitleI18n] = useState<I18nText>(EMPTY_I18N);
  const [descriptionI18n, setDescriptionI18n] = useState<I18nText>(EMPTY_I18N);
  const [criteriaI18n, setCriteriaI18n] = useState<I18nText>(EMPTY_I18N);
  const {
    data: enterpriseData,
    error: loadError,
    loading: loadingData,
    reload,
  } = useServerResource(enterprisesResource.key, (signal) =>
    fetchListResource<{ enterprises: EnterpriseSummary[] }>(enterprisesResource, signal),
  );
  const enterprises = enterpriseData?.enterprises ?? [];
  const form = useForm<CreateValues>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(createSchema),
    defaultValues: {
      enterpriseId: "",
      targetSeconds: "",
      maxInWaitingArea: "",
      visibility: "hidden",
      availableFrom: "",
      mandatory: false,
    },
  });
  const [scheduledPublish, setScheduledPublish] = useState(false);

  async function onSubmit(values: CreateValues) {
    const title = titleI18n.en.trim();
    if (!title) {
      toast.error(t("englishTitleRequired"), t("toastCreateChallenge"));
      setStep("basics");
      return;
    }
    try {
      const created = await api.post<Challenge>("/api/challenges", {
        enterpriseId: Number(values.enterpriseId),
        title,
        titleI18n: i18nWithEnglishFallback(titleI18n),
        description: descriptionI18n.en.trim() || undefined,
        descriptionI18n: descriptionI18n.en.trim()
          ? i18nWithEnglishFallback(descriptionI18n)
          : null,
        criteria: criteriaI18n.en.trim() || null,
        criteriaI18n: criteriaI18n.en.trim() ? i18nWithEnglishFallback(criteriaI18n) : null,
        prizes: normalizePrizes(prizes),
        judgingPanelCriteria: normalizeQuestions(questions),
        targetSeconds: values.targetSeconds ? Number(values.targetSeconds) : null,
        maxInWaitingArea: values.maxInWaitingArea ? Number(values.maxInWaitingArea) : null,
        mandatory: values.mandatory,
        availableFrom:
          values.visibility === "hidden" ? fromDatetimeLocal(values.availableFrom) : null,
      });
      if (values.visibility === "visible") {
        try {
          await api.post(`/api/challenges/${created.id}/publish`, {});
        } catch (error) {
          toast.error(apiErrorText(error, t, t("checkBuilderFields")), t("toastCreateChallenge"));
        }
      }
      toast.success(t("challengeCreated"), { compactTitle: t("toastCreateChallenge") });
      onCreated(created);
    } catch (error) {
      toast.error(errorText(error, t, t("checkBuilderFields")), t("toastCreateChallenge"));
    }
  }

  const stepIndex = STEPS.indexOf(step);
  const goPrevious = () => {
    if (stepIndex > 0) setStep(STEPS[stepIndex - 1]);
  };
  const goNext = () => {
    if (stepIndex < STEPS.length - 1) setStep(STEPS[stepIndex + 1]);
  };

  if (loadingData) {
    return (
      <div className="flex items-center justify-center py-20" role="status" aria-busy="true">
        <Spinner className="size-6" />
        <span className="sr-only">{t("loading")}</span>
      </div>
    );
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        {loadError ? (
          <ContextualError
            message={apiErrorText(loadError, t, t("couldNotLoadChallengeData"))}
            onRetry={reload}
          />
        ) : null}

        <Tabs value={step} onValueChange={(value) => setStep(value)}>
          <TabBar aria-label={t("challengeCreationSteps")}>
            <TabsTrigger value="basics">{t("contentTabLabel")}</TabsTrigger>
            <TabsTrigger value="prizes">{t("prizesTabLabel")}</TabsTrigger>
            <TabsTrigger value="judging">{t("judgingTabLabel")}</TabsTrigger>
            <TabsTrigger value="publish">{t("publishTabLabel")}</TabsTrigger>
          </TabBar>

          <TabsContent value="basics" className="space-y-6 pt-4">
            <SectionCard variant="plain" title={t("challengeBasicsTitle")}>
              <div className="space-y-5">
                <FormField
                  control={form.control}
                  name="enterpriseId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t("enterpriseLabel")}</FormLabel>
                      <FormControl>
                        <EntityCombobox
                          options={enterprises}
                          value={field.value}
                          onChange={field.onChange}
                          getId={(enterprise) => enterprise.id}
                          getLabel={(enterprise) => `${enterprise.name} (#${enterprise.id})`}
                          placeholder={t("selectEnterprisePlaceholder")}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <MultilingualInput
                  label={t("titleLabel")}
                  value={titleI18n}
                  onChange={setTitleI18n}
                />
                <MultilingualInput
                  label={t("descriptionLabel")}
                  optional
                  textarea
                  value={descriptionI18n}
                  onChange={setDescriptionI18n}
                />
                <MultilingualInput
                  label={t("publicCriteria")}
                  hint={<InfoHint label={t("publicCriteria")}>{t("hintPublicCriteria")}</InfoHint>}
                  optional
                  textarea
                  value={criteriaI18n}
                  onChange={setCriteriaI18n}
                />
                <FormField
                  control={form.control}
                  name="mandatory"
                  render={({ field }) => (
                    <FormItem className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-1">
                        <FormLabel>{t("mandatoryChallengeLabel")}</FormLabel>
                        <InfoHint label={t("mandatoryChallengeLabel")}>
                          {t("hintMandatoryChallenge")}
                        </InfoHint>
                      </div>
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </div>
            </SectionCard>
          </TabsContent>

          <TabsContent value="prizes" className="space-y-6 pt-4">
            <SectionCard
              variant="plain"
              title={t("prizesLabel")}
              state={<InfoHint label={t("prizesLabel")}>{t("hintPrizes")}</InfoHint>}
            >
              <PrizeBuilder value={prizes} onChange={setPrizes} />
            </SectionCard>
          </TabsContent>

          <TabsContent value="judging" className="space-y-6 pt-4">
            <SectionCard
              variant="plain"
              title={t("judgingPanel")}
              state={<InfoHint label={t("judgingPanel")}>{t("hintJudgingPanel")}</InfoHint>}
            >
              <JudgingPanelBuilder value={questions} onChange={setQuestions} />
            </SectionCard>
            <SectionCard variant="plain" title={t("judgingTimingTitle")}>
              <div className="grid gap-5 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="targetSeconds"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex items-center gap-1">
                        <FormLabel>{t("presentationTimePerTeam")}</FormLabel>
                        <InfoHint label={t("presentationTimePerTeam")}>
                          {t("hintPresentationTime")}
                        </InfoHint>
                      </div>
                      <FormControl>
                        <DurationInput value={field.value} onChange={field.onChange} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="maxInWaitingArea"
                  render={({ field }) => (
                    <FormItem>
                      <div className="flex items-center gap-1">
                        <FormLabel>{t("waitingRoomCapacity")}</FormLabel>
                        <InfoHint label={t("waitingRoomCapacity")}>
                          {t("hintWaitingCapacity")}
                        </InfoHint>
                      </div>
                      <FormControl>
                        <Input type="number" min={0} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </SectionCard>
          </TabsContent>

          <TabsContent value="publish" className="space-y-6 pt-4">
            <SectionCard
              variant="plain"
              title={t("publicationTitle")}
              state={<InfoHint label={t("publicationTitle")}>{t("hintPublication")}</InfoHint>}
            >
              <PublicationFormFields
                id="challenge-publication"
                form={form}
                scheduled={scheduledPublish}
                setScheduled={setScheduledPublish}
              />
            </SectionCard>
          </TabsContent>
        </Tabs>

        <div className="form-action-footer flex flex-wrap items-center justify-between gap-3">
          <SaveStatus
            showIcon={!form.formState.isSubmitting}
            state={
              form.formState.isSubmitting
                ? "saving"
                : form.formState.isDirty ||
                    titleI18n.en.trim() ||
                    descriptionI18n.en.trim() ||
                    criteriaI18n.en.trim() ||
                    prizes.length > 0 ||
                    questions.length > 0
                  ? "unsaved"
                  : "saved"
            }
          />
          <div className="flex items-center gap-2">
            {stepIndex > 0 && (
              <Button type="button" variant="outline" onClick={goPrevious}>
                <ArrowLeftIcon aria-hidden="true" className="size-4" />
                {t("previous")}
              </Button>
            )}
            {stepIndex < STEPS.length - 1 ? (
              <Button type="button" onClick={goNext}>
                {t("next")}
                <ArrowRightIcon aria-hidden="true" className="size-4" />
              </Button>
            ) : (
              <SubmitButton pending={form.formState.isSubmitting}>
                {t("createChallenge")}
              </SubmitButton>
            )}
          </div>
        </div>
      </form>
    </Form>
  );
}
