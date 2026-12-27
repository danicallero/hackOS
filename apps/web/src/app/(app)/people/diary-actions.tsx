"use client";

import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { useCallback, useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { InlineTextForm, inlineEditorTriggerId } from "@/components/common/inline-text-form";
import { MoreMenu } from "@/components/common/more-menu";
import { StarButton } from "@/components/common/star-button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type Translate, useLocale } from "@/lib/i18n";
import type { DiaryMark, SponsorCard } from "@/lib/sponsor-collection";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { DirectoryEntry } from "./person-row";

export interface DiaryEntry {
  id: number;
  kind: "person" | "sponsor";
  starred: boolean;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  person: DirectoryEntry | null;
  sponsor: SponsorCard | null;
}

export interface DiaryHandlers {
  busyId: number | null;
  onToggleStar: (mark: DiaryMark) => void;
  /** Every open note keeps its own draft, so opening another loses nothing. */
  editingNotes: ReadonlySet<number>;
  onEditNote: (mark: DiaryMark) => void;
  onSaveNote: (mark: DiaryMark, note: string) => Promise<boolean>;
  onCloseNote: (mark: DiaryMark) => void;
  onRemove: (mark: DiaryMark, title: string) => void;
}

const NOTE_MAX = 500;

function DiaryMenu({
  mark,
  name,
  handlers,
  size,
  t,
}: {
  mark: DiaryMark;
  name: string;
  handlers: DiaryHandlers;
  size: "icon" | "icon-xs";
  t: Translate;
}) {
  return (
    <MoreMenu
      variant="ghost"
      size={size}
      id={inlineEditorTriggerId(noteEditorId(mark.id))}
      label={t("rowActionsAria", { name })}
      disabled={handlers.busyId === mark.id}
      onCloseAutoFocus={(event) => {
        const field = document.getElementById(noteEditorId(mark.id));
        if (!field) return;
        event.preventDefault();
        field.focus();
      }}
    >
      <DropdownMenuItem onSelect={() => handlers.onEditNote(mark)}>
        {mark.note ? t("diaryEditNote") : t("diaryAddNote")}
      </DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onSelect={() => handlers.onRemove(mark, name)}>
        {t("diaryRemoveFromDiary")}
      </DropdownMenuItem>
    </MoreMenu>
  );
}

/**
 * Clicks must not reach the row link, including ones from the menu, whose portal bubbles
 * through this React subtree (#935).
 */
export function PersonActions({
  name,
  mark,
  handlers,
  size = "icon-xs",
}: {
  name: string;
  mark: DiaryMark;
  handlers: DiaryHandlers;
  size?: "icon" | "icon-xs";
}) {
  const { t } = useLocale();
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: only stops clicks from activating the row; the controls inside are buttons.
    <div
      className="flex items-center justify-end gap-0.5"
      onClick={(event) => event.stopPropagation()}
    >
      <StarButton
        starred={mark.starred}
        label={`${t("diaryFavourite")}: ${name}`}
        size={size}
        disabled={handlers.busyId === mark.id}
        onToggle={() => handlers.onToggleStar(mark)}
      />
      <DiaryMenu mark={mark} name={name} handlers={handlers} size={size} t={t} />
    </div>
  );
}

export function FavouritesToggle({
  pressed,
  onPressedChange,
  compact,
}: {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  compact?: boolean;
}) {
  const { t } = useLocale();
  return (
    <IconButton
      type="button"
      variant="outline"
      size={compact ? "icon" : "default"}
      aria-pressed={pressed}
      label={t("diaryFavourites")}
      onClick={() => onPressedChange(!pressed)}
    >
      <StarIcon
        aria-hidden="true"
        weight={pressed ? "fill" : "regular"}
        className={cn(pressed && "text-warning")}
      />
      {!compact && t("diaryFavourites")}
    </IconButton>
  );
}

const noteEditorId = (id: number) => `diary-note-${id}`;

export function hasContactNote(mark: DiaryMark, handlers: DiaryHandlers): boolean {
  return Boolean(mark.note) || handlers.editingNotes.has(mark.id);
}

/** #935: private to the reader, read and edited in the same place. */
export function ContactNote({
  mark,
  handlers,
  clamp = false,
}: {
  mark: DiaryMark;
  handlers: DiaryHandlers;
  clamp?: boolean;
}) {
  const { t } = useLocale();
  if (!handlers.editingNotes.has(mark.id)) {
    return (
      <p
        className={cn(
          "text-muted-foreground text-sm whitespace-pre-line wrap-break-word",
          clamp && "line-clamp-2",
        )}
      >
        {mark.note}
      </p>
    );
  }
  return (
    <div className="relative z-raised">
      <InlineTextForm
        id={noteEditorId(mark.id)}
        label={t("diaryNote")}
        value={mark.note}
        multiline
        maxLength={NOTE_MAX}
        className="-mx-1.5"
        onSave={(note) => handlers.onSaveNote(mark, note ?? "")}
        onClose={() => handlers.onCloseNote(mark)}
      />
    </div>
  );
}

/** The caller owns the entry list (#935). */
export function useDiaryMutations({
  onReplace,
  onRemoved,
}: {
  onReplace: (entry: DiaryEntry) => void;
  onRemoved: (id: number) => void;
}) {
  const { t } = useLocale();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingNotes, setEditingNotes] = useState<ReadonlySet<number>>(new Set());
  const [removeTarget, setRemoveTarget] = useState<(DiaryMark & { title: string }) | null>(null);

  const patch = useCallback(
    async (id: number, body: { starred: boolean }, title: string) => {
      setBusyId(id);
      try {
        onReplace(await api.patch<DiaryEntry>(`/api/me/diary/${id}`, body));
        return true;
      } catch (err) {
        toast.error(apiErrorText(err, t, t("diaryCouldNotSave")), title);
        return false;
      } finally {
        setBusyId(null);
      }
    },
    [onReplace, t],
  );

  // #935: favouriting never adds or removes an entry.
  const handlers = useMemo<DiaryHandlers>(
    () => ({
      busyId,
      onToggleStar: (mark) => void patch(mark.id, { starred: !mark.starred }, t("diaryFavourite")),
      editingNotes,
      onEditNote: (mark) => setEditingNotes((current) => new Set(current).add(mark.id)),
      onSaveNote: async (mark, note) => {
        if (note === (mark.note ?? "")) return true;
        // A failure is shown under the note.
        onReplace(await api.patch<DiaryEntry>(`/api/me/diary/${mark.id}`, { note }));
        toast.success(t("diaryNoteSaved"), { compactTitle: t("diaryNote") });
        return true;
      },
      onCloseNote: (mark) =>
        setEditingNotes((current) => new Set([...current].filter((id) => id !== mark.id))),
      onRemove: (mark, title) => setRemoveTarget({ ...mark, title }),
    }),
    [busyId, editingNotes, onReplace, patch, t],
  );

  async function confirmRemove() {
    if (!removeTarget) return;
    const target = removeTarget;
    setBusyId(target.id);
    try {
      await api.delete(`/api/me/diary/${target.id}`);
      onRemoved(target.id);
      setRemoveTarget(null);
      toast.success(t("diaryRemoved"), { compactTitle: t("diaryRemoveFromDiary") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("diaryCouldNotSave")), t("diaryRemoveFromDiary"));
    } finally {
      setBusyId(null);
    }
  }

  const dialogs = (
    <>
      <AlertModal
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
        title={t("diaryRemoveQuestion", { name: removeTarget?.title ?? "" })}
        description={t("diaryRemoveBody")}
        cancelLabel={t("cancel")}
        confirmLabel={t("remove")}
        destructive
        pending={removeTarget !== null && busyId === removeTarget.id}
        onConfirm={() => void confirmRemove()}
      />
    </>
  );

  return { handlers, dialogs };
}
