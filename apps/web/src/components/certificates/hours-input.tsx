import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** #1083: certified hours carry their unit inside the field, so the figure never reads as a count. */
export function HoursInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  const { t } = useLocale();
  return (
    <div className={cn("relative", className)}>
      <Input
        type="number"
        min={0.01}
        max={999}
        step={0.01}
        inputMode="decimal"
        {...props}
        className="pr-8 tabular-nums"
      />
      <span
        aria-hidden="true"
        className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm"
      >
        {t("hoursUnit")}
      </span>
    </div>
  );
}
