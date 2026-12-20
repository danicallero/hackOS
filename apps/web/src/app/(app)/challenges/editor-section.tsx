import { InfoHint } from "@/components/common/info-hint";
import { PageSection } from "@/components/common/page-section";

/** One block of the challenge editor and its creation form (H44), as in Profile and account. */
export function EditorSection({
  title,
  hint,
  description,
  action,
  children,
}: {
  title: string;
  hint?: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="py-6 first:pt-4">
      <PageSection
        prominent
        title={title}
        action={
          hint || action ? (
            <>
              {hint && <InfoHint label={title}>{hint}</InfoHint>}
              {action}
            </>
          ) : undefined
        }
      >
        {description && <p className="text-muted-foreground text-pretty text-sm">{description}</p>}
        <div className="space-y-(--space-within-section)">{children}</div>
      </PageSection>
    </div>
  );
}
