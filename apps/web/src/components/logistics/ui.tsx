import { Label } from "@/components/ui/label";
import { apiErrorText } from "@/lib/api-error-text";
import type { Translate } from "@/lib/i18n";

export function errorMessage(err: unknown, t: Translate, fallback: string): string {
  return apiErrorText(err, t, fallback);
}

/**
 * The label block keeps a stable height so a hint does not move its control relative to a
 * neighboring field (H22-H26).
 */
export function Field({
  id,
  label,
  hint,
  required = false,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex min-h-control flex-col justify-start">
        <Label htmlFor={id} required={required}>
          {label}
        </Label>
        {hint && <p className="type-meta text-pretty">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
