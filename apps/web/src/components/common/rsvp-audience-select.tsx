"use client";

import { ChoiceRow } from "@/components/common/form-rows";
import { useAudienceRoles } from "@/hooks/use-audience-roles";
import { useLocale } from "@/lib/i18n";

/** H59: holding any chosen role is enough to be asked. */
export function RsvpAudienceRows({
  id,
  value,
  onChange,
}: {
  id: string;
  value: number[];
  onChange: (roleIds: number[]) => void;
}) {
  const { t } = useLocale();
  const { roles } = useAudienceRoles();
  return (
    <fieldset id={id} className="contents">
      <legend className="sr-only">{t("rsvpAudience")}</legend>
      {roles.map((role) => (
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
