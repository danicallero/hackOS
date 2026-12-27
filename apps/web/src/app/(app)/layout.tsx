import { InAppHistoryTracker } from "@/components/common/in-app-history-tracker";
import { SavedTranslationReviewProvider } from "@/components/common/saved-translation-review";
import { PublicContentShell } from "@/components/layout/public-content-shell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <InAppHistoryTracker />
      <SavedTranslationReviewProvider>
        <PublicContentShell>{children}</PublicContentShell>
      </SavedTranslationReviewProvider>
    </>
  );
}
