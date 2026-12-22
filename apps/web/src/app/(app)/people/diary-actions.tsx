"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { useCallback, useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { IconButton } from "@/components/common/icon-button";
import { InlineTextForm, inlineEditorTriggerId } from "@/components/common/inline-text-form";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type Translate, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { DirectoryEntry } from "./person-row";

/** #935 */
export interface SponsorCard {
  enterpriseId: number;
  name: string;
  logoUrl: string | null;
  logoNegativeUrl: string | null;
  description: string | null;
  /** H44 */
  descriptionTranslations?: Record<string, string>;
  website: string | null;
  challenges: { id: number; name: string }[];
}

/** #935: `starred` only marks a saved entry and never adds or removes it. */
export interface DiaryMark {
  id: number;
  starred: boolean;
  note: string | null;
}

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

function StarButton({
  mark,
  name,
  handlers,
  t,
}: {
  mark: DiaryMark;
  name: string;
  handlers: DiaryHandlers;
  t: Translate;
}) {
  return (
    <IconButton
      variant="ghost"
      label={`${t("diaryFavourite")}: ${name}`}
      aria-pressed={mark.starred}
      disabled={handlers.busyId === mark.id}
      onClick={() => handlers.onToggleStar(mark)}
    >
      <StarIcon
        aria-hidden="true"
        weight={mark.starred ? "fill" : "regular"}
        className={cn("size-5", mark.starred ? "text-warning" : "text-foreground/60")}
      />
    </IconButton>
  );
}

function DiaryMenu({
  mark,
  name,
  handlers,
  t,
}: {
  mark: DiaryMark;
  name: string;
  handlers: DiaryHandlers;
  t: Translate;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          variant="ghost"
          id={inlineEditorTriggerId(noteEditorId(mark.id))}
          label={`${t("openMenuAria")}: ${name}`}
          disabled={handlers.busyId === mark.id}
        >
          <DotsThreeIcon aria-hidden="true" weight="bold" className="size-5 text-foreground/60" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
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
          {t("diaryRemoveTitle")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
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
}: {
  name: string;
  mark: DiaryMark;
  handlers: DiaryHandlers;
}) {
  const { t } = useLocale();
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: only stops clicks from activating the row; the controls inside are buttons.
    <div
      className="flex items-center justify-end gap-0.5"
      onClick={(event) => event.stopPropagation()}
    >
      <StarButton mark={mark} name={name} handlers={handlers} t={t} />
      <DiaryMenu mark={mark} name={name} handlers={handlers} t={t} />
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
      variant={pressed ? "secondary" : "outline"}
      size={compact ? "icon" : "default"}
      aria-pressed={pressed}
      label={t("diaryFavourites")}
      onClick={() => onPressedChange(!pressed)}
    >
      <StarIcon
        aria-hidden="true"
        weight={pressed ? "fill" : "regular"}
        className={cn("size-4", pressed && "text-warning")}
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
    async (id: number, body: { starred?: boolean; note?: string }, title: string) => {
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
        const saved = await patch(mark.id, { note }, t("diaryNote"));
        if (saved) toast.success(t("diaryNoteSaved"), { compactTitle: t("diaryNote") });
        return saved;
      },
      onCloseNote: (mark) =>
        setEditingNotes((current) => new Set([...current].filter((id) => id !== mark.id))),
      onRemove: (mark, title) => setRemoveTarget({ ...mark, title }),
    }),
    [busyId, editingNotes, patch, t],
  );

  async function confirmRemove() {
    if (!removeTarget) return;
    const target = removeTarget;
    setBusyId(target.id);
    try {
      await api.delete(`/api/me/diary/${target.id}`);
      onRemoved(target.id);
      setRemoveTarget(null);
      toast.success(t("diaryRemoved"), { compactTitle: t("diaryRemoveTitle") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("diaryCouldNotSave")), t("diaryRemoveTitle"));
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
