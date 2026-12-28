import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { PlainButton } from "@/components/common/plain-button";
import { IconButton } from "@/components/ui/icon-button";
import { HoverHint } from "@/components/ui/tooltip";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const NAMED_VALUES = 2;

/** docs/design/ui-standard.md §3: one applied category, whatever number of values it holds. */
export function FilterChip({
  label,
  values,
  onEdit,
  onRemove,
  className,
}: {
  label: string;
  values: readonly string[];
  /** Opens the filter where its values are chosen. */
  onEdit?: () => void;
  onRemove: () => void;
  className?: string;
}) {
  const { t } = useLocale();
  const name = `${label}: ${values.join(", ")}`;
  const hidden = values.length - NAMED_VALUES;
  const text = (
    <>
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="max-w-48 truncate font-medium">
        {values.slice(0, NAMED_VALUES).join(", ")}
      </span>
      {hidden > 0 && <span className="shrink-0 tabular-nums">+{hidden}</span>}
    </>
  );
  const body = "flex h-full min-w-0 items-center gap-1 rounded-full pl-3 pr-1 text-xs";
  return (
    <span
      data-slot="filter-chip"
      className={cn(
        "inline-flex h-control-xs max-w-full min-w-0 items-center rounded-full bg-muted",
        className,
      )}
    >
      {onEdit ? (
        <HoverHint text={name}>
          <PlainButton
            aria-label={t("editScheduleFieldAria", { field: name })}
            className={cn(body, "button-interaction hover:bg-row-hover")}
            onClick={onEdit}
          >
            {text}
          </PlainButton>
        </HoverHint>
      ) : (
        <HoverHint text={name}>
          <span className={body}>{text}</span>
        </HoverHint>
      )}
      <IconButton
        label={t("removeItemLabel", { name })}
        size="icon-xs"
        variant="ghost"
        className="shrink-0 rounded-full text-muted-foreground hover:text-foreground"
        onClick={onRemove}
      >
        <XIcon aria-hidden="true" />
      </IconButton>
    </span>
  );
}
