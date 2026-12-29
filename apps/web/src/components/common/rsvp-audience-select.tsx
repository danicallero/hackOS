"use client";

import { ContextualError } from "@/components/common/contextual-error";
import { ChoiceRow } from "@/components/common/form-rows";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { RequiredMark } from "@/components/ui/label";
import { useAudienceRoles } from "@/hooks/use-audience-roles";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

/** H59: what a role picker shows in place of its roles; nothing once there are some. */
export function AudienceRolesStatus({
  audienceRoles: { roles, error, loading, reload },
}: {
  audienceRoles: ReturnType<typeof useAudienceRoles>;
}) {
  const { t } = useLocale();
  if (roles.length > 0) return null;
  return (
    <div className="p-3">
      {error ? (
        <ContextualError
          message={apiErrorText(error, t, t("couldNotLoadRoles"))}
          error={error}
          onRetry={reload}
        />
      ) : loading ? (
        <SkeletonRegion>
          <SkeletonRows rows={2} compact />
        </SkeletonRegion>
      ) : (
        <p className="text-sm text-muted-foreground">{t("noRoles")}</p>
      )}
    </div>
  );
}

/** H59: holding any chosen role is enough to be asked. */
export function RsvpAudienceRows({
  id,
  required = false,
  value,
  onChange,
}: {
  id: string;
  required?: boolean;
  value: number[];
  onChange: (roleIds: number[]) => void;
}) {
  const { t } = useLocale();
  const audienceRoles = useAudienceRoles();
  return (
    <fieldset id={id} className="contents">
      <legend className="sr-only">
        {t("rsvpAudience")}
        {required && <RequiredMark />}
      </legend>
      <AudienceRolesStatus audienceRoles={audienceRoles} />
      {audienceRoles.roles.map((role) => (
        <ChoiceRow
          key={role.id}
          type="checkbox"
          label={role.name}
          checked={value.includes(role.id)}
          onChange={() =>
            onChange(
              value.includes(role.id)
                ? value.filter((chosen) => chosen !== role.id)
                : [...value, role.id],
            )
          }
        />
      ))}
    </fieldset>
  );
}
