"use client";

// #1420, R011

import type { DiscordServerSettings } from "@hackos/shared/campaigns";
import { useEffect, useState } from "react";
import { FieldRow, RowGroup, SwitchRow } from "@/components/common/form-rows";
import { AnnotatedSection } from "@/components/common/settings-layout";
import { SkeletonRows } from "@/components/common/skeletons";
import { Hint } from "@/components/ui/hint";
import { LinkButton } from "@/components/ui/link-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCategorySaveState } from "@/hooks/use-category-save-state";
import { useSaveError } from "@/hooks/use-save-error";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { ConfigForm } from "./config-form";
import { SettingsLoadState } from "./settings-load-state";
import { useSettingsDraft } from "./use-settings-draft";

const PATH = "/api/campaigns/discord";
const NONE = "none";
const ID = "discord-server";

type Sponsors = {
  channelId: string | null;
  roleId: string | null;
};

type Draft = {
  serverId: string | null;
  sponsors: Sponsors | null;
};

const isSame = (a: Draft, b: Draft) =>
  a.serverId === b.serverId &&
  a.sponsors?.channelId === b.sponsors?.channelId &&
  a.sponsors?.roleId === b.sponsors?.roleId;

export function DiscordTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const resource = useServerResource([PATH], (signal) =>
    api.get<DiscordServerSettings>(PATH, { signal }),
  );
  const { part, draft, data, error, reload, update } = useSettingsDraft<
    DiscordServerSettings,
    Draft
  >({
    resource,
    toDraft: ({ serverId, sponsors }) => ({ serverId, sponsors }),
    isSame,
    isInvalid: ({ sponsors }) => sponsors !== null && !(sponsors.channelId && sponsors.roleId),
    write: (next) => api.put<DiscordServerSettings>(PATH, next),
    titleKey: "discord",
    saveErrorKey: "couldNotSaveDiscordSettings",
  });
  const [pending, setPending] = useState(false);
  const [showMissing, setShowMissing] = useState(false);
  const { saveError, failSave, clearSaveError } = useSaveError(draft);
  const [, setSaveState] = useCategorySaveState(part.dirty, onDirtyChange);

  // The bot is invited in another tab, and coming back is when its new server is looked for.
  const { refresh } = resource;
  useEffect(() => {
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!part.dirty || pending) return;
    setShowMissing(part.invalid);
    if (part.invalid) return;
    setPending(true);
    setSaveState("saving");
    clearSaveError();
    try {
      await part.save();
      setSaveState("saved");
      toast.success(t("saved"), { compactTitle: t("discord") });
    } catch (failure) {
      setSaveState("error");
      failSave(apiErrorText(failure, t, t(part.saveErrorKey)));
    }
    setPending(false);
  }

  return (
    <ConfigForm
      onSubmit={onSubmit}
      pending={pending}
      dirty={part.dirty}
      error={saveError}
      onDiscard={part.discard}
    >
      <AnnotatedSection title={t("discord")}>
        {draft && data ? (
          <div className="space-y-(--space-within-section)">
            <ServerChoice
              settings={data}
              serverId={draft.serverId}
              onChange={(serverId) =>
                update(() => ({
                  serverId,
                  sponsors: serverId === data.serverId ? data.sponsors : null,
                }))
              }
            />
            {data.bot && data.sponsorOptions && draft.serverId === data.serverId && (
              <SponsorRole
                bot={data.bot.name}
                options={data.sponsorOptions}
                sponsors={draft.sponsors}
                showMissing={showMissing}
                onChange={(sponsors) => update((current) => ({ ...current, sponsors }))}
              />
            )}
          </div>
        ) : (
          <SettingsLoadState error={error} errorKey="couldNotLoadDiscordSettings" onRetry={reload}>
            <SkeletonRows rows={1} compact />
          </SettingsLoadState>
        )}
      </AnnotatedSection>
    </ConfigForm>
  );
}

function ServerChoice({
  settings: { bot },
  serverId,
  onChange,
}: {
  settings: DiscordServerSettings;
  serverId: string | null;
  onChange: (serverId: string | null) => void;
}) {
  const { t } = useLocale();
  if (!bot) return <Hint>{t("discordNoBot")}</Hint>;
  const isGone = serverId !== null && !bot.servers.some(({ id }) => id === serverId);
  return (
    <div className="space-y-3">
      <RowGroup>
        <FieldRow
          id={ID}
          label={t("discordServer")}
          error={isGone ? t("discordServerGone", { bot: bot.name }) : undefined}
        >
          <Select
            value={serverId ?? NONE}
            onValueChange={(value) => onChange(value === NONE ? null : value)}
          >
            <SelectTrigger id={ID} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t("discordServerNone")}</SelectItem>
              {isGone && <SelectItem value={serverId}>{serverId}</SelectItem>}
              {bot.servers.map(({ id, name }) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldRow>
      </RowGroup>
      <LinkButton href={bot.inviteUrl} newTab variant="outline">
        {t("discordInvite", { bot: bot.name })}
      </LinkButton>
    </div>
  );
}

function SponsorRole({
  bot,
  options: { channels, roles, inviteUrl },
  sponsors,
  showMissing,
  onChange,
}: {
  bot: string;
  options: NonNullable<DiscordServerSettings["sponsorOptions"]>;
  sponsors: Sponsors | null;
  showMissing: boolean;
  onChange: (sponsors: Sponsors | null) => void;
}) {
  const { t } = useLocale();
  const canGive = !inviteUrl && roles.length > 0;
  return (
    <div className="space-y-3">
      <RowGroup>
        <SwitchRow
          id="discord-sponsors"
          label={t("discordSponsorRole")}
          hint={t("discordSponsorRoleHint", { bot })}
          checked={sponsors !== null}
          disabled={!sponsors && !canGive}
          onCheckedChange={(on) => onChange(on ? { channelId: null, roleId: null } : null)}
        />
        {sponsors && (
          <>
            <Choice
              id="discord-sponsor-channel"
              label={t("discordSponsorChannel")}
              options={channels}
              value={sponsors.channelId}
              showMissing={showMissing}
              onChange={(channelId) => onChange({ ...sponsors, channelId })}
            />
            <Choice
              id="discord-sponsor-role"
              label={t("discordSponsorRoleField")}
              options={roles}
              value={sponsors.roleId}
              showMissing={showMissing}
              onChange={(roleId) => onChange({ ...sponsors, roleId })}
            />
          </>
        )}
      </RowGroup>
      {inviteUrl ? (
        <LinkButton href={inviteUrl} newTab variant="outline">
          {t("discordInviteRoles", { bot })}
        </LinkButton>
      ) : (
        roles.length === 0 && <Hint>{t("discordNoRoles", { bot })}</Hint>
      )}
    </div>
  );
}

function Choice({
  id,
  label,
  options,
  value,
  showMissing,
  onChange,
}: {
  id: string;
  label: string;
  options: readonly { id: string; name: string }[];
  value: string | null;
  showMissing: boolean;
  onChange: (id: string) => void;
}) {
  const { t } = useLocale();
  const isGone = value !== null && !options.some((option) => option.id === value);
  const missing = showMissing && !value ? t("fieldRequired") : undefined;
  return (
    <FieldRow id={id} label={label} error={isGone ? t("discordSponsorGone") : missing} required>
      <Select value={isGone ? "" : (value ?? "")} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={t("discordSponsorChoose")} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FieldRow>
  );
}
