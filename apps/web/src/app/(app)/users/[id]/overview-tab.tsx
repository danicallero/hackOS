"use client";

// The person's staff notes. Single fields (diet included) are edited in the
// record's PropertyList; the primary email changes from the header menu.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useEffect, useState } from "react";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { PageSection } from "@/components/common/page-section";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { UserDetail } from "@/lib/types";
import { MealPlanSection } from "./meal-plan-section";

export function OverviewTab({
  user,
  onUpdated,
}: {
  user: UserDetail;
  onUpdated: () => Promise<void>;
}) {
  const canWrite = useCan(CAPABILITIES.USERS_WRITE);
  const { t } = useLocale();
  return (
    <div className="space-y-(--page-section-gap)">
      {canWrite ? (
        <StaffNotes user={user} onUpdated={onUpdated} />
      ) : (
        <PageSection prominent title={t("staffNotesLabel")}>
          <p className="text-sm whitespace-pre-wrap">{user.notes}</p>
        </PageSection>
      )}
      {user.isSponsorRep && <MealPlanSection userId={user.id} />}
    </div>
  );
}

function StaffNotes({ user, onUpdated }: { user: UserDetail; onUpdated: () => Promise<void> }) {
  const { t } = useLocale();
  const saved = user.notes ?? "";
  const [draft, setDraft] = useState(saved);
  const [pending, setPending] = useState(false);
  useEffect(() => setDraft(saved), [saved]);

  async function submit() {
    setPending(true);
    try {
      await api.patch<UserDetail>(`/api/users/${user.id}`, { notes: draft.trim() || null });
      await onUpdated();
      toast.success(t("profileUpdated"), { compactTitle: t("toastSaveProfile") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveProfile")), t("toastSaveProfile"));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <PageSection prominent title={t("staffNotesLabel")}>
        <Textarea
          aria-label={t("staffNotesLabel")}
          rows={5}
          maxLength={4000}
          value={draft}
          placeholder={t("internalNotesPlaceholder")}
          onChange={(event) => setDraft(event.target.value)}
        />
      </PageSection>
      <ContextualSaveBar
        dirty={draft !== saved}
        pending={pending}
        onDiscard={() => setDraft(saved)}
      />
    </form>
  );
}
