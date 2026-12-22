"use client";

import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { useCallback, useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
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
  onEditNote: (mark: DiaryMark, title: string) => void;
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
          label={`${t("openMenuAria")}: ${name}`}
          disabled={handlers.busyId === mark.id}
        >
          <DotsThreeIcon aria-hidden="true" weight="bold" className="size-5 text-foreground/60" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => handlers.onEditNote(mark, name)}>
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

export function NoteDialog({
  target,
  pending,
  onClose,
  onSave,
}: {
  target: (DiaryMark & { title: string }) | null;
  pending: boolean;
  onClose: () => void;
  onSave: (note: string) => void;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState(target?.note ?? "");
  const [trackedId, setTrackedId] = useState(target?.id ?? null);
  if ((target?.id ?? null) !== trackedId) {
    setTrackedId(target?.id ?? null);
    setDraft(target?.note ?? "");
  }
  const unchanged = draft.trim() === (target?.note ?? "");
  return (
    <Modal
      open={target !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={target?.title ?? t("diaryNote")}
      size="sm"
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={pending || unchanged}
            onClick={() => onSave(draft)}
          >
            {t("save")}
          </Button>
        </>
      }
    >
      <label htmlFor="diary-note" className="sr-only">
        {t("diaryNote")}
      </label>
      <Textarea
        id="diary-note"
        value={draft}
        maxLength={NOTE_MAX}
        rows={5}
        disabled={pending}
        onChange={(event) => setDraft(event.target.value)}
      />
    </Modal>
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
  const [noteTarget, setNoteTarget] = useState<(DiaryMark & { title: string }) | null>(null);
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
      onEditNote: (mark, title) => setNoteTarget({ ...mark, title }),
      onRemove: (mark, title) => setRemoveTarget({ ...mark, title }),
    }),
    [busyId, patch, t],
  );

  async function saveNote(note: string) {
    if (!noteTarget) return;
    if (await patch(noteTarget.id, { note }, t("diaryNote"))) {
      setNoteTarget(null);
      toast.success(t("diaryNoteSaved"), { compactTitle: t("diaryNote") });
    }
  }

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
      <NoteDialog
        target={noteTarget}
        pending={noteTarget !== null && busyId === noteTarget.id}
        onClose={() => setNoteTarget(null)}
        onSave={(note) => void saveNote(note)}
      />
      <AlertModal
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRemoveTarget(null);
        }}
        title={t("diaryRemoveTitle")}
        description={removeTarget?.title ?? ""}
        cancelLabel={t("cancel")}
        confirmLabel={t("remove")}
        destructive
        pending={removeTarget !== null && busyId === removeTarget.id}
        onConfirm={() => void confirmRemove()}
      >
        <p className="text-muted-foreground text-pretty text-sm">{t("diaryRemoveBody")}</p>
      </AlertModal>
    </>
  );

  return { handlers, dialogs };
}
