import { InfoHint } from "@/components/common/info-hint";
import { SectionCard } from "@/components/common/section-card";

/**
 * One block of the challenge editor and its creation form (H44): a named open
 * section, as in Profile and account. The tab draws the hairlines between them.
 */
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
    // The wrapper takes the tab's hairline; a plain SectionCard has no border to draw it on.
    <div className="py-8 first:pt-6">
      <SectionCard
        variant="plain"
        title={title}
        state={hint ? <InfoHint label={title}>{hint}</InfoHint> : undefined}
        description={description}
        action={action}
      >
        {children}
      </SectionCard>
    </div>
  );
}
