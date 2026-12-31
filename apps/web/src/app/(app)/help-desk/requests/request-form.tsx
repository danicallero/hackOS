"use client";
import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { useEffect, useId, useState } from "react";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { ContextualError } from "@/components/common/contextual-error";
import { CheckboxRow } from "@/components/common/form-rows";
import { TopicsPicker } from "@/components/help-desk/shared";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useHelpdeskSchedule } from "@/hooks/use-helpdesk-schedule";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import type { HelpChallengeOption, HelpRequest, HelpTopic } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { HelpdeskClosedNotice } from "./closed-notice";

const DESCRIPTION_MAX = 500;

/** Editing moves the request to the end of the queue. The editor's footer submits by `id`. */
export function RequestForm({
  id: formId,
  onSaved,
  request,
  onDirtyChange,
  onPendingChange,
  onBlockedChange,
}: {
  id?: string;
  onSaved: () => void;
  request?: HelpRequest;
  onDirtyChange?: (dirty: boolean) => void;
  onPendingChange?: (pending: boolean) => void;
  onBlockedChange?: (blocked: boolean) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const [topics, setTopics] = useState<HelpTopic[]>(request?.topics ?? []);
  const other = topics.length === 0;
  const [challenge, setChallenge] = useState(
    request?.challenge ? String(request.challenge.id) : "none",
  );
  const [preferSponsor, setPreferSponsor] = useState(request?.preferSponsor ?? false);
  const [description, setDescription] = useState(request?.description ?? "");
  const [location, setLocation] = useState(request?.location ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [submitted, setSubmitted] = useState(false);
  const tooLong = overLimit(description, DESCRIPTION_MAX);
  const descriptionMissing = submitted && !description.trim();
  const locationMissing = submitted && !location.trim();
  // Opening hours only close creation, not editing.
  const hours = useHelpdeskSchedule(!request);
  const closed = !request && hours.closed;
  const challenges = useServerResource(["helpdesk", "challenges"], (signal) =>
    api.get<{ challenges: HelpChallengeOption[] }>("/api/helpdesk/challenges", {
      signal,
    }),
  );
  useLiveReload(REALTIME_SCOPES.PUBLIC_CONTENT, [EVENTS.DATA_CHANGED], challenges.refresh);
  const dirty = request
    ? description !== request.description ||
      location !== request.location ||
      preferSponsor !== request.preferSponsor ||
      challenge !== (request.challenge ? String(request.challenge.id) : "none") ||
      topics.map((topic) => topic.id).join(",") !==
        request.topics.map((topic) => topic.id).join(",")
    : !!description || !!location || topics.length > 0 || challenge !== "none" || preferSponsor;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    onPendingChange?.(pending);
  }, [pending, onPendingChange]);
  const blocked = closed || topics.length > 5;
  useEffect(() => {
    onBlockedChange?.(blocked);
  }, [blocked, onBlockedChange]);
  useEffect(
    () => () => {
      onDirtyChange?.(false);
      onPendingChange?.(false);
      onBlockedChange?.(false);
    },
    [onDirtyChange, onPendingChange, onBlockedChange],
  );
  const mine = challenges.data?.challenges.filter((item) => item.mine) ?? [];
  const rest = challenges.data?.challenges.filter((item) => !item.mine) ?? [];
  async function save() {
    setPending(true);
    setError(null);
    try {
      const body = {
        topicIds: topics.map((topic) => topic.id),
        other,
        challengeId: challenge === "none" ? null : Number(challenge),
        preferSponsor,
        description: description.trim(),
        location: location.trim(),
      };
      if (request) await api.patch(`/api/helpdesk/requests/${request.id}`, body);
      else
        await api.post("/api/helpdesk/requests", {
          ...body,
        });
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  }
  return (
    <form
      id={formId}
      noValidate
      className="space-y-(--space-within-section)"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || blocked || (request && !dirty)) return;
        setSubmitted(true);
        if (!description.trim() || !location.trim() || tooLong) {
          focusFirstInvalid(event.currentTarget);
          return;
        }
        void save();
      }}
    >
      <fieldset className="space-y-(--space-within-section)" disabled={pending}>
        <div className="space-y-2">
          <Label htmlFor={`${id}-topics`}>{t("helpDeskCategories")}</Label>
          <TopicsPicker
            id={`${id}-topics`}
            value={topics}
            onChange={setTopics}
            disabled={pending}
          />
          <p className="text-muted-foreground text-sm text-pretty">
            {t("helpDeskCategoriesPresentOnly")}
          </p>
          {topics.length > 5 ? <FieldError>{t("helpDeskMaxCategories")}</FieldError> : null}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-challenge`}>{t("helpDeskChallenge")}</Label>
          <Select
            value={challenge}
            onValueChange={(value) => {
              setChallenge(value);
              if (value === "none") setPreferSponsor(false);
            }}
            disabled={pending || challenges.loading}
          >
            <SelectTrigger id={`${id}-challenge`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("helpDeskNoChallenge")}</SelectItem>
              {mine.length ? (
                <SelectGroup>
                  <SelectLabel>{t("helpDeskMyChallenges")}</SelectLabel>
                  {mine.map((item) => (
                    <SelectItem key={item.id} value={String(item.id)}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ) : null}
              {rest.length ? (
                <SelectGroup>
                  {mine.length ? <SelectLabel>{t("helpDeskAllChallenges")}</SelectLabel> : null}
                  {rest.map((item) => (
                    <SelectItem key={item.id} value={String(item.id)}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ) : null}
            </SelectContent>
          </Select>
          {challenges.error ? (
            <ContextualError
              message={apiErrorText(challenges.error, t, t("helpDeskLoadError"))}
              error={challenges.error}
              onRetry={challenges.reload}
            />
          ) : null}
        </div>
        <CheckboxRow
          id={`${id}-prefer-sponsor`}
          label={t("helpDeskPreferSponsor")}
          hint={t("helpDeskPreferSponsorHint")}
          checked={preferSponsor && challenge !== "none"}
          disabled={pending || challenge === "none"}
          onCheckedChange={setPreferSponsor}
        />
        <div className="space-y-2">
          <Label htmlFor={`${id}-description`} required>
            {t("helpDeskDescription")}
          </Label>
          <Textarea
            id={`${id}-description`}
            required
            aria-invalid={descriptionMissing || tooLong}
            aria-describedby={`${id}-description-count${descriptionMissing ? ` ${id}-description-error` : ""}`}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          <CharacterCount
            id={`${id}-description-count`}
            value={description}
            max={DESCRIPTION_MAX}
          />
          {descriptionMissing && (
            <FieldError id={`${id}-description-error`}>{t("fieldRequired")}</FieldError>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-location`} required>
            {t("helpDeskLocation")}
          </Label>
          <Input
            id={`${id}-location`}
            required
            maxLength={120}
            aria-invalid={locationMissing}
            aria-describedby={locationMissing ? `${id}-location-error` : undefined}
            value={location}
            onChange={(event) => setLocation(event.target.value)}
          />
          {locationMissing && (
            <FieldError id={`${id}-location-error`}>{t("fieldRequired")}</FieldError>
          )}
        </div>
      </fieldset>
      {error ? <ContextualError message={apiErrorText(error, t, t("helpDeskSaveError"))} /> : null}
      {request ? null : (
        <div className="min-h-5">
          <HelpdeskClosedNotice schedule={hours.data} />
        </div>
      )}
    </form>
  );
}
