import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Text, TextInput, View } from "react-native";
import { AdaptiveFrame } from "@/components/adaptive-frame";
import { SheetModal } from "@/components/app-sheet";
import { FloatingGlassButton } from "@/components/native-ui";
import { useLocale } from "@/lib/i18n";
import { colors, type } from "@/theme";
import { CHROME_MAX_FONT_SIZE_MULTIPLIER, CHROME_MIN_FONT_SCALE } from "@/theme/dynamic-type";

const NOTE_MAX_LENGTH = 500;
const HEADER_HEIGHT = 76;

/**
 * The owner's private note on one diary entry, person or company (#935).
 *
 * A native page sheet rather than a hand-made centered card: the card had to
 * be re-centered above every keyboard (iOS hid Save behind the keys; Android,
 * edge-to-edge, never resized the modal). The sheet keeps a fixed header,
 * circular Cancel and Save in the corners as in the CV viewer and team
 * sheets, and a field that fills the space the keyboard leaves.
 */
export function DiaryNoteEditor({
  visible,
  initialNote,
  onClose,
  onSave,
}: {
  visible: boolean;
  initialNote: string | null;
  onClose: () => void;
  onSave: (note: string) => void;
}) {
  const { t } = useLocale();
  const [note, setNote] = useState("");
  useEffect(() => {
    if (visible) setNote(initialNote ?? "");
  }, [visible, initialNote]);
  return (
    <SheetModal visible={visible} animationType="slide" onRequestClose={onClose}>
      <AdaptiveFrame>
        <View
          style={{
            alignItems: "center",
            height: HEADER_HEIGHT,
            justifyContent: "center",
            paddingHorizontal: 72,
          }}
        >
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            maxFontSizeMultiplier={CHROME_MAX_FONT_SIZE_MULTIPLIER}
            adjustsFontSizeToFit
            minimumFontScale={CHROME_MIN_FONT_SCALE}
            style={{ color: colors.label, fontSize: type.body.fontSize, fontWeight: "600" }}
          >
            {t("diaryNote")}
          </Text>
        </View>
        <KeyboardAvoidingView
          behavior="padding"
          keyboardVerticalOffset={process.env.EXPO_OS === "ios" ? HEADER_HEIGHT : 0}
          style={{ flex: 1, paddingBottom: 16, paddingHorizontal: 20 }}
        >
          <TextInput
            accessibilityLabel={t("diaryNote")}
            autoFocus
            multiline
            maxLength={NOTE_MAX_LENGTH}
            value={note}
            onChangeText={setNote}
            placeholder={t("diaryTourProfileNote")}
            placeholderTextColor={colors.tertiaryLabel}
            // #935: written straight on the sheet, as a notes app, not in a box floating on it.
            style={{
              color: colors.label,
              flex: 1,
              fontSize: type.title3.fontSize,
              lineHeight: 28,
              paddingHorizontal: 4,
              paddingTop: 4,
              textAlignVertical: "top",
            }}
          />
        </KeyboardAvoidingView>
        <FloatingGlassButton
          top={16}
          side="left"
          icon="xmark"
          accessibilityLabel={t("cancel")}
          onPress={onClose}
        />
        <FloatingGlassButton
          top={16}
          side="right"
          icon="checkmark"
          tintColor={colors.accent}
          accessibilityLabel={t("save")}
          onPress={() => onSave(note)}
        />
      </AdaptiveFrame>
    </SheetModal>
  );
}
