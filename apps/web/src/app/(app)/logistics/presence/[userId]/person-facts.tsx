import { useLocale } from "@/lib/i18n";
import type { AccreditationLookup } from "@/lib/logistics";

function intoleranceLabel(item: { label: unknown }, fallback: string): string {
  if (typeof item.label === "string") return item.label;
  if (item.label && typeof item.label === "object") {
    const label = item.label as Record<string, unknown>;
    return String(label.es ?? label.en ?? label.gl ?? fallback);
  }
  return fallback;
}

/** H22: what the desk checks about a person, only where there is a value. */
export function PersonFacts({ person }: { person: AccreditationLookup }) {
  const { t } = useLocale();
  const facts = [
    [t("dniLabel"), person.dni],
    [t("shirtSize"), person.shirtSize],
    [
      t("foodLabel"),
      person.intolerances
        .map((item) => intoleranceLabel(item, t("intoleranceFallback")))
        .join(", "),
    ],
    [t("notesLabel"), person.foodIntoleranceNotes || person.notes],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));
  if (facts.length === 0) return null;

  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-3">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted-foreground text-xs">{label}</dt>
          <dd className="text-sm font-medium wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
