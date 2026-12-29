"use client";

// #1420, R011

import {
  canGiveDiscordRole,
  type DiscordRoleKind,
  type DiscordRoleOption,
  type DiscordRoleSettings,
  type DiscordServerSettings,
} from "@hackos/shared/campaigns";
import { useEffect, useState } from "react";
import { FieldRow, RowGroup } from "@/components/common/form-rows";
import { MultiSelect } from "@/components/common/multi-select";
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
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { ConfigForm } from "./config-form";
import { SettingsLoadState } from "./settings-load-state";
import { useSettingsDraft } from "./use-settings-draft";

const PATH = "/api/campaigns/discord";
const NONE = "none";
const ID = "discord-server";

type Draft = {
  serverId: string | null;
  roles: DiscordRoleSettings;
};

const NO_ROLES: DiscordRoleSettings = {
  sponsorRoleId: null,
  organizerRoleId: null,
  organizerFrom: [],
};

const isSame = (a: Draft, b: Draft) =>
  a.serverId === b.serverId &&
  a.roles.sponsorRoleId === b.roles.sponsorRoleId &&
  a.roles.organizerRoleId === b.roles.organizerRoleId &&
  a.roles.organizerFrom.length === b.roles.organizerFrom.length &&
  a.roles.organizerFrom.every((id) => b.roles.organizerFrom.includes(id));

const isRepeated = ({ sponsorRoleId, organizerRoleId }: DiscordRoleSettings) =>
  organizerRoleId !== null && organizerRoleId === sponsorRoleId;

const lacksOrganizers = ({ organizerRoleId, organizerFrom }: DiscordRoleSettings) =>
  organizerRoleId !== null && organizerFrom.length === 0;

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
    toDraft: ({ serverId, roles }) => ({ serverId, roles }),
    isSame,
    isInvalid: ({ roles }) => isRepeated(roles) || lacksOrganizers(roles),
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
                  roles: serverId === data.serverId ? data.roles : NO_ROLES,
                }))
              }
            />
            {data.bot && data.roleOptions && draft.serverId === data.serverId && (
              <Roles
                bot={data.bot.name}
                options={data.roleOptions}
                chosen={draft.roles}
                showMissing={showMissing}
                onChange={(roles) => update((current) => ({ ...current, roles }))}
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

type RoleOptions = NonNullable<DiscordServerSettings["roleOptions"]>;

/** H43 */
function Roles({
  bot,
  options: { roles, organizerFrom, inviteUrl, needsSecret, missingRedirect },
  chosen,
  showMissing,
  onChange,
}: {
  bot: string;
  options: RoleOptions;
  chosen: DiscordRoleSettings;
  showMissing: boolean;
  onChange: (roles: DiscordRoleSettings) => void;
}) {
  const { t } = useLocale();
  const isReady = !inviteUrl && !needsSecret && !missingRedirect;
  const cannotGive = !roles.some((role) => canGiveDiscordRole(role, "organizer"));
  const missing = showMissing && lacksOrganizers(chosen) ? t("fieldRequired") : undefined;
  const repeated = isRepeated(chosen) ? t("discordRoleRepeated") : undefined;
  return (
    <div className="space-y-3">
      <RowGroup title={t("discordRoles")}>
        <RoleChoice
          kind="sponsor"
          bot={bot}
          roles={roles}
          value={chosen.sponsorRoleId}
          disabled={!isReady}
          onChange={(sponsorRoleId) => onChange({ ...chosen, sponsorRoleId })}
        />
        <RoleChoice
          kind="organizer"
          bot={bot}
          roles={roles}
          value={chosen.organizerRoleId}
          error={repeated}
          disabled={!isReady}
          onChange={(organizerRoleId) =>
            onChange({
              ...chosen,
              organizerRoleId,
              organizerFrom: organizerRoleId ? chosen.organizerFrom : [],
            })
          }
        />
        {chosen.organizerRoleId && (
          <FieldRow
            id="discord-organizer-from"
            label={t("discordOrganizerFrom")}
            error={missing}
            required
          >
            <MultiSelect
              id="discord-organizer-from"
              className="w-full"
              options={organizerFrom.map(({ id, name }) => ({ value: String(id), label: name }))}
              value={chosen.organizerFrom.map(String)}
              placeholder={t("discordOrganizerFromPlaceholder")}
              aria-invalid={Boolean(missing)}
              onChange={(ids) => onChange({ ...chosen, organizerFrom: ids.map(Number) })}
            />
          </FieldRow>
        )}
      </RowGroup>
      <Hint>{t("discordRolesHint", { bot })}</Hint>
      {inviteUrl ? (
        <LinkButton href={inviteUrl} newTab variant="outline">
          {t("discordInviteRoles", { bot })}
        </LinkButton>
      ) : (
        cannotGive && <Hint>{t("discordNoRoles", { bot })}</Hint>
      )}
      {needsSecret && <Hint>{t("discordNeedsSecret")}</Hint>}
      {missingRedirect && (
        <Hint>
          {t("discordNeedsRedirect")}
          <code className="block break-all">{missingRedirect}</code>
        </Hint>
      )}
    </div>
  );
}

const LABEL: Record<DiscordRoleKind, MessageKey> = {
  sponsor: "discordSponsorRole",
  organizer: "discordOrganizerRole",
};

const PROBLEMS: Record<
  NonNullable<DiscordRoleOption["problem"]>,
  { inList: MessageKey; chosen: MessageKey }
> = {
  above_bot: { inList: "discordRoleOptionAboveBot", chosen: "discordRoleAboveBot" },
  administrator: { inList: "discordRoleOptionAdministrator", chosen: "discordRoleAdministrator" },
  powerful: { inList: "discordRoleOptionPowerful", chosen: "discordRolePowerful" },
};

function RoleChoice({
  kind,
  bot,
  roles,
  value,
  error,
  disabled,
  onChange,
}: {
  kind: DiscordRoleKind;
  bot: string;
  roles: readonly DiscordRoleOption[];
  value: string | null;
  error?: string;
  disabled: boolean;
  onChange: (id: string | null) => void;
}) {
  const { t } = useLocale();
  const id = `discord-${kind}-role`;
  const saved = roles.find((role) => role.id === value);
  const problemOf = (role: DiscordRoleOption) =>
    role.problem && !canGiveDiscordRole(role, kind) ? PROBLEMS[role.problem] : null;
  const problem = saved && problemOf(saved);
  const stopped = problem ? t(problem.chosen, { role: saved.name, bot }) : undefined;
  const isGone = value !== null && !saved;
  return (
    <FieldRow
      id={id}
      label={t(LABEL[kind])}
      error={isGone ? t("discordRoleGone") : (stopped ?? error)}
    >
      <Select
        value={isGone ? "" : (value ?? NONE)}
        disabled={disabled && value === null}
        onValueChange={(next) => onChange(next === NONE ? null : next)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{t("discordRoleNone")}</SelectItem>
          {roles.map((role) => {
            const reason = problemOf(role);
            return (
              <SelectItem key={role.id} value={role.id} disabled={reason !== null}>
                {reason ? `${role.name} (${t(reason.inList)})` : role.name}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </FieldRow>
  );
}
