"use client";

// #1420, R011

import {
  canGiveDiscordRole,
  type DiscordRoleOption,
  type DiscordRoleSettings,
  type DiscordServerSettings,
} from "@hackos/shared/campaigns";
import { useEffect, useState } from "react";
import { FieldRow, RowGroup } from "@/components/common/form-rows";
import { RoleDot } from "@/components/common/role-dot";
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
  pairs: [],
};

const roleOf = ({ pairs }: DiscordRoleSettings, hackosRoleId: number) =>
  pairs.find((pair) => pair.hackosRoleId === hackosRoleId)?.discordRoleId ?? null;

const isSame = (a: Draft, b: Draft) =>
  a.serverId === b.serverId &&
  a.roles.sponsorRoleId === b.roles.sponsorRoleId &&
  a.roles.pairs.length === b.roles.pairs.length &&
  a.roles.pairs.every(
    ({ hackosRoleId, discordRoleId }) => roleOf(b.roles, hackosRoleId) === discordRoleId,
  );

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
    isInvalid: () => false,
    write: (next) => api.put<DiscordServerSettings>(PATH, next),
    titleKey: "discord",
    saveErrorKey: "couldNotSaveDiscordSettings",
  });
  const [pending, setPending] = useState(false);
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
            {data.roleOptions && !data.roleOptions.answersCommands && (
              <Hint>{t("discordCannotCall")}</Hint>
            )}
            {data.bot && data.roleOptions && draft.serverId === data.serverId && (
              <Roles
                bot={data.bot.name}
                options={data.roleOptions}
                chosen={draft.roles}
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
  options: { roles, hackosRoles, inviteUrl, needsSecret, missingRedirect },
  chosen,
  onChange,
}: {
  bot: string;
  options: RoleOptions;
  chosen: DiscordRoleSettings;
  onChange: (roles: DiscordRoleSettings) => void;
}) {
  const { t } = useLocale();
  const isReady = !inviteUrl && !needsSecret && !missingRedirect;
  const cannotGive = !roles.some((role) => canGiveDiscordRole(role, "team"));
  const pair = (hackosRoleId: number, discordRoleId: string | null) => {
    const others = chosen.pairs.filter((one) => one.hackosRoleId !== hackosRoleId);
    const pairs = discordRoleId ? [...others, { hackosRoleId, discordRoleId }] : others;
    onChange({ ...chosen, pairs });
  };
  const shared = { bot, roles, disabled: !isReady };
  return (
    <div className="space-y-3">
      <RowGroup title={t("discordRoles")}>
        <RoleChoice
          {...shared}
          id="discord-sponsor-role"
          label={t("discordSponsorRole")}
          to="sponsors"
          value={chosen.sponsorRoleId}
          onChange={(sponsorRoleId) => onChange({ ...chosen, sponsorRoleId })}
        />
        {hackosRoles.map(({ id, name }) => (
          <RoleChoice
            key={id}
            {...shared}
            id={`discord-role-${id}`}
            label={name}
            to="team"
            value={roleOf(chosen, id)}
            onChange={(discordRoleId) => pair(id, discordRoleId)}
          />
        ))}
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

const PROBLEMS: Record<
  NonNullable<DiscordRoleOption["problem"]>,
  { inList: MessageKey; chosen: MessageKey }
> = {
  above_bot: { inList: "discordRoleOptionAboveBot", chosen: "discordRoleAboveBot" },
  administrator: { inList: "discordRoleOptionAdministrator", chosen: "discordRoleAdministrator" },
  powerful: { inList: "discordRoleOptionPowerful", chosen: "discordRolePowerful" },
};

function RoleChoice({
  id,
  label,
  to,
  bot,
  roles,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  to: "sponsors" | "team";
  bot: string;
  roles: readonly DiscordRoleOption[];
  value: string | null;
  disabled: boolean;
  onChange: (id: string | null) => void;
}) {
  const { t } = useLocale();
  const saved = roles.find((role) => role.id === value);
  const problemOf = (role: DiscordRoleOption) =>
    role.problem && !canGiveDiscordRole(role, to) ? PROBLEMS[role.problem] : null;
  const problem = saved && problemOf(saved);
  const stopped = problem ? t(problem.chosen, { role: saved.name, bot }) : undefined;
  const isGone = value !== null && !saved;
  const isAdministrator = !problem && saved?.problem === "administrator";
  return (
    <FieldRow
      id={id}
      label={label}
      error={isGone ? t("discordRoleGone") : stopped}
      hint={isAdministrator ? t("discordRoleGivesAdministrator") : undefined}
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
                <RoleDot color={role.color} />
                {reason ? `${role.name} (${t(reason.inList)})` : role.name}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </FieldRow>
  );
}
