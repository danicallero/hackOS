import type { Control, FieldValues, Path } from "react-hook-form";
import { SwitchRow } from "@/components/common/form-rows";
import { InfoHint } from "@/components/common/info-hint";
import { FormField } from "@/components/ui/form";
import { useLocale } from "@/lib/i18n";

/** H44 */
export function MandatoryField<T extends FieldValues & { mandatory: boolean }>({
  control,
}: {
  control: Control<T>;
}) {
  const { t } = useLocale();
  return (
    <FormField
      control={control}
      name={"mandatory" as Path<T>}
      render={({ field }) => (
        <SwitchRow
          plain
          label={t("mandatoryChallengeLabel")}
          labelClassName="font-medium"
          aside={
            <InfoHint label={t("mandatoryChallengeLabel")}>{t("hintMandatoryChallenge")}</InfoHint>
          }
          checked={field.value}
          onCheckedChange={field.onChange}
        />
      )}
    />
  );
}
