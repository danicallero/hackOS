"use client";

import { GraduationCapIcon } from "@phosphor-icons/react/dist/csr/GraduationCap";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import type { Column } from "@/components/common/data-table";
import { DegreePicker } from "@/components/common/degree-picker";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useLibraryList } from "@/hooks/use-library-list";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { writeServerState } from "@/lib/server-state";
import { toast } from "@/lib/toast";
// Curated degree directory: same self-service proposal limits as universities,
// with staff create, rename and deletion controls in the shared Libraries area.
import { libraryRowActions } from "./library-row-actions";
import { LibraryTable, libraryNameColumn } from "./library-table";
import { LibraryToolbar } from "./library-toolbar";

interface Degree {
  id: number;
  name: string;
}
const NAME_MAX_LENGTH = 200;

export function DegreesManager() {
  const { t } = useLocale();
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim(), 200);
  const resourceKey = ["libraries", "degrees", query];
  const {
    data,
    loading,
    errorMessage: error,
    stale,
    refetch: load,
  } = useLibraryList(
    resourceKey,
    async (signal) =>
      (
        await api.get<{ degrees: Degree[] }>("/api/public/degrees", {
          query: { q: query || undefined },
          cache: "no-cache",
          signal,
        })
      ).degrees,
    "couldNotLoadDirectory",
  );
  const entries = data ?? [];
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Degree | null>(null);
  const [normalizationSource, setNormalizationSource] = useState<Degree | null>(null);
  const [normalizationTargetId, setNormalizationTargetId] = useState("");
  const [normalizing, setNormalizing] = useState(false);
  const [normalizationError, setNormalizationError] = useState<string | null>(null);
  const openCreate = () => {
    setName("");
    setCreating(true);
  };
  async function rename(row: Degree, next: string) {
    await api.patch(`/api/degrees/${row.id}`, { name: next });
    writeServerState(
      resourceKey,
      entries.map((entry) => (entry.id === row.id ? { ...entry, name: next } : entry)),
    );
  }
  async function save() {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await api.post("/api/degrees", { name });
      toast.success(t("degreeSaved"), { compactTitle: t("toastSaveDegree") });
      setCreating(false);
      load();
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("couldNotSaveDegree")), t("toastSaveDegree"));
    } finally {
      setSaving(false);
    }
  }
  async function remove() {
    if (!deleting) return;
    setSaving(true);
    try {
      await api.delete(`/api/degrees/${deleting.id}`);
      toast.success(t("degreeDeleted"), { compactTitle: t("toastDeleteDegree") });
      setDeleting(null);
      load();
    } catch (cause) {
      toast.error(apiErrorText(cause, t, t("couldNotDeleteDegree")), t("toastDeleteDegree"));
    } finally {
      setSaving(false);
    }
  }
  async function normalizeDegree() {
    if (!normalizationSource || !normalizationTargetId) {
      setNormalizationError(t("chooseDegreeToKeep"));
      return;
    }
    if (normalizationTargetId === String(normalizationSource.id)) {
      setNormalizationError(t("chooseDifferentDegree"));
      return;
    }
    setNormalizing(true);
    setNormalizationError(null);
    try {
      await api.post(`/api/degrees/${normalizationSource.id}/normalize`, {
        targetId: Number(normalizationTargetId),
      });
      toast.success(t("degreesNormalized"), { compactTitle: t("toastSaveDegree") });
      setNormalizationSource(null);
      setNormalizationTargetId("");
      load();
    } catch (cause) {
      setNormalizationError(apiErrorText(cause, t, t("couldNotNormalizeDegrees")));
    } finally {
      setNormalizing(false);
    }
  }
  const columns: Column<Degree>[] = [
    libraryNameColumn(t, {
      maxLength: NAME_MAX_LENGTH,
      errorMessage: t("couldNotSaveDegree"),
      errorTitle: t("toastSaveDegree"),
      onRename: rename,
    }),
  ];
  return (
    <div className="space-y-4">
      {stale && <StaleDataNotice onRetry={() => load()} />}
      <LibraryToolbar
        search={search}
        onSearchChange={setSearch}
        searchLabel={t("searchDegreesPlaceholder")}
        count={entries.length}
        addLabel={t("addDegree")}
        onAdd={openCreate}
      />
      <LibraryTable
        columns={columns}
        entries={entries}
        getName={(row) => row.name}
        loading={loading}
        search={search}
        onClearSearch={() => setSearch("")}
        error={error}
        onRetry={() => load()}
        emptyTitle={t("noDegreesYetTitle")}
        rowActions={(row) =>
          libraryRowActions(t, {
            merge: {
              label: t("normalizeDegree"),
              onSelect: () => {
                setNormalizationSource(row);
                setNormalizationTargetId("");
                setNormalizationError(null);
              },
            },
            onDelete: () => setDeleting(row),
          })
        }
      />
      <SidePanelEditor
        open={creating}
        onOpenChange={setCreating}
        icon={GraduationCapIcon}
        title={t("newDegreeTitle")}
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setCreating(false)}>
              {t("cancel")}
            </Button>
            <SubmitButton pending={saving} onClick={save}>
              {t("addDegree")}
            </SubmitButton>
          </>
        }
      >
        <div className="space-y-2">
          <Label htmlFor="degree-name">{t("name")}</Label>
          <Input
            id="degree-name"
            maxLength={NAME_MAX_LENGTH}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </SidePanelEditor>
      <AlertModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteDegreeTitle")}
        description={deleting ? t("removeFromDirectoryInline", { name: deleting.name }) : ""}
        cancelLabel={t("cancel")}
        confirmLabel={t("deleteAction")}
        destructive
        pending={saving}
        onConfirm={remove}
      />
      <AlertModal
        open={normalizationSource !== null}
        onOpenChange={(open) => {
          if (!open && !normalizing) {
            setNormalizationSource(null);
            setNormalizationTargetId("");
            setNormalizationError(null);
          }
        }}
        title={t("normalizeDegreeTitle")}
        description={
          normalizationSource ? t("normalizeDegreeDesc", { name: normalizationSource.name }) : ""
        }
        cancelLabel={t("cancel")}
        confirmLabel={t("normalizeDegree")}
        destructive
        pending={normalizing}
        onConfirm={normalizeDegree}
      >
        <div className="space-y-2">
          <label htmlFor="degree-normalization-target" className="text-sm font-medium">
            {t("degreeToKeep")}
          </label>
          <DegreePicker
            id="degree-normalization-target"
            value={normalizationTargetId}
            onChange={(value) => {
              setNormalizationTargetId(value);
              setNormalizationError(null);
            }}
            inDialog
          />
          {normalizationError && (
            <p role="alert" className="text-destructive text-sm">
              {normalizationError}
            </p>
          )}
        </div>
      </AlertModal>
    </div>
  );
}
