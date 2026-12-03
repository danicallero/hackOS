import type { Control, FieldValues, Path } from "react-hook-form";
import { InfoHint } from "@/components/common/info-hint";
import { FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import { useLocale } from "@/lib/i18n";

/** The staff-only "every project takes part" switch of the editor and creation form (H44). */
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
        <FormItem className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-1">
            <FormLabel>{t("mandatoryChallengeLabel")}</FormLabel>
            <InfoHint label={t("mandatoryChallengeLabel")}>{t("hintMandatoryChallenge")}</InfoHint>
          </div>
          <FormControl>
            <Switch checked={field.value} onCheckedChange={field.onChange} />
          </FormControl>
        </FormItem>
      )}
    />
  );
}
