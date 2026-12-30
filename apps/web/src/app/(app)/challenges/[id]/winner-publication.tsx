"use client";
import { useCallback, useEffect, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { ContextualError } from "@/components/common/contextual-error";
import { DateTimeInput } from "@/components/common/datetime-input";
import { SaveStatus } from "@/components/common/save-status";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { fromLocalInputValue, toLocalInputValue } from "@/lib/datetime";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { SaveState } from "@/lib/save-state";
import { EditorSection } from "../editor-section";

type Publication = { publishAt: string | null; publishedAt: string | null };
/** H60: private editor data. */
export function WinnerPublication({ challengeId }: { challengeId: number }) {
  const { t } = useLocale();
  const [publication, setPublication] = useState<Publication | null>(null);
  const [value, setValue] = useState("");
  const [state, setState] = useState<SaveState>("saved");
  const [failure, setFailure] = useState<{
    cause: unknown;
    /** Said on render: a load that depended on `t` would run again on a change of language and drop edits. */
    fallback: MessageKey;
    action: "load" | "save";
  } | null>(null);
  useUnsavedChangesGuard(state === "unsaved" || state === "error");
  const load = useCallback(async () => {
    try {
      const result = await api.get<Publication>(
        `/api/challenges/${challengeId}/winners/publication`,
        { cache: "no-store" },
      );
      setPublication(result);
      setValue(toLocalInputValue(result.publishAt));
      setFailure(null);
    } catch (cause) {
      setFailure({ cause, fallback: "couldNotLoadWinners", action: "load" });
    }
  }, [challengeId]);
  useEffect(() => {
    void load();
  }, [load]);
  async function save() {
    setState("saving");
    setFailure(null);
    try {
      const result = await api.put<Publication>(
        `/api/challenges/${challengeId}/winners/publication`,
        { publishAt: fromLocalInputValue(value) },
      );
      setPublication(result);
      setState("saved");
    } catch (cause) {
      setFailure({ cause, fallback: "couldNotSaveWinner", action: "save" });
      setState("error");
    }
  }
  return (
    <EditorSection title={t("projectWinnersPublishAt")}>
      {failure && (
        <ContextualError
          message={apiErrorText(failure.cause, t, t(failure.fallback))}
          error={failure.cause}
          onRetry={failure.action === "save" ? save : load}
        />
      )}
      {publication?.publishedAt ? (
        <p className="text-sm">{t("projectWinnersPublished")}</p>
      ) : (
        <p className="mb-4 text-sm text-muted-foreground">{t("projectWinnersPrivate")}</p>
      )}
      <Label className="sr-only" htmlFor="winner-publication-date">
        {t("projectWinnersPublishAt")}
      </Label>
      <DateTimeInput
        id="winner-publication-date"
        className="sm:max-w-80"
        value={value}
        disabled={!publication || state === "saving"}
        onChange={(next) => {
          setValue(next);
          setState("unsaved");
        }}
      />
      <ActionGroup className="pt-4">
        <Button
          type="button"
          onClick={() => void save()}
          loading={state === "saving"}
          disabled={!publication || state === "saved"}
        >
          {t("saveChanges")}
        </Button>
        <SaveStatus state={state} showIcon={state !== "saving"} />
      </ActionGroup>
    </EditorSection>
  );
}
