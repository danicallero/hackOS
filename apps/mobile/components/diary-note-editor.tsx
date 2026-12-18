import { useEffect, useRef, useState } from "react";
import { TextInput } from "react-native";
import { activityTint } from "@/components/activity-hero";
import { useInk } from "@/components/form-ink";
import { OptionSheet } from "@/components/schedule-form-parts";
import { useLocale } from "@/lib/i18n";
import { useImageTint } from "@/lib/image-tint";
import { space, type } from "@/theme";

const NOTE_MAX_LENGTH = 500;
/** How long after the last keystroke the note saves itself. */
const AUTOSAVE_AFTER_MS = 800;

/** The person's colour, darkened as a category's is, so the glass reads under white text. */
function noteTint(color: string | null): string {
  const opacity = process.env.EXPO_OS === "ios" ? 0.6 : 1;
  const match = color?.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!match) return activityTint(null, opacity);
  const [r, g, b] = match.slice(1).map((hex) => Math.round(Number.parseInt(hex, 16) * 0.7));
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

/**
 * The owner's private note on one person (#935), on the same glass sheet as the activity
 * creator's pickers (Audience and the rest): the person's colour over the glass, a header with
 * its symbol, and the text written straight on it, without a box or a keyboard until tapped.
 * It saves itself a moment after typing stops, and closing keeps anything left.
 */
export function DiaryNoteEditor({
  visible,
  initialNote,
  photoUrl,
  onClose,
  onSave,
}: {
  visible: boolean;
  initialNote: string | null;
  /** Whose note it is: the sheet takes their photo's colour. */
  photoUrl?: string | null;
  onClose: () => void;
  /** Saves without closing: called a moment after typing stops, and on close if anything is left. */
  onSave: (note: string) => void;
}) {
  const { t } = useLocale();
  const { color } = useImageTint(photoUrl);
  const [note, setNote] = useState("");
  const saved = useRef("");
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ note, onSave });
  latest.current = { note, onSave };
  // Seeded when it opens only: the saved note coming back after an autosave must not overwrite
  // what has been typed since.
  // biome-ignore lint/correctness/useExhaustiveDependencies: initialNote is read at opening only
  useEffect(() => {
    if (!visible) return;
    setNote(initialNote ?? "");
    saved.current = (initialNote ?? "").trim();
  }, [visible]);
  const flush = () => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    const { note: current, onSave: save } = latest.current;
    if (current.trim() === saved.current) return;
    saved.current = current.trim();
    save(current);
  };
  // Leaving with a save still pending (the sheet swiped away) keeps it too.
  const flushOnLeave = useRef(flush);
  flushOnLeave.current = flush;
  useEffect(() => () => flushOnLeave.current(), []);
  if (!visible) return null;
  const change = (next: string) => {
    setNote(next);
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(flush, AUTOSAVE_AFTER_MS);
  };
  const close = () => {
    flush();
    onClose();
  };
  return (
    <OptionSheet tint={noteTint(color)} icon="note.text" title={t("diaryNote")} onClose={close}>
      <NoteField value={note} onChange={change} />
    </OptionSheet>
  );
}

function NoteField({ value, onChange }: { value: string; onChange: (note: string) => void }) {
  const { t } = useLocale();
  const ink = useInk();
  return (
    <TextInput
      accessibilityLabel={t("diaryNote")}
      testID="diary-note-field"
      multiline
      maxLength={NOTE_MAX_LENGTH}
      value={value}
      onChangeText={onChange}
      placeholder={t("diaryTourProfileNote")}
      placeholderTextColor={ink.tertiaryLabel}
      keyboardAppearance={ink.scheme}
      style={{
        color: ink.label,
        fontSize: type.body.fontSize,
        lineHeight: 23,
        minHeight: 160,
        paddingHorizontal: space.xs,
        paddingVertical: space.sm,
        textAlignVertical: "top",
      }}
    />
  );
}
