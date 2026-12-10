import { useCallback, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { ActivityBackdrop, ActivityHero, activityTint } from "@/components/activity-hero";
import { ErrorToast, type FormError } from "@/components/error-toast";
import { BACKDROP_INK } from "@/components/form-ink";
import { FormModalShell } from "@/components/form-modal-sections";
import { GlassSection } from "@/components/schedule-form-parts";
import { apiErrorText } from "@/lib/api-error-reason";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { projectMutation } from "@/lib/projects";
import { space, type } from "@/theme";

const NAME_MAX = 80;
const AMBIENT_KIND = "talk";

/**
 * H19: the project creator, in the format of the activity creator: a whole-screen card over a
 * colour wash with inset-grouped glass rows and Cancel / Create floating at its corners.
 */
export function NewProjectModal({
  visible,
  onClose,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const { t } = useLocale();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FormError | null>(null);
  const dismissError = useCallback(() => setError(null), []);
  const valid = name.trim().length > 0 && !pending;

  async function create() {
    if (!valid) return;
    setPending(true);
    setError(null);
    try {
      const created = await projectMutation<{ id: number }>("/api/me/projects", "POST", {
        name: name.trim(),
      });
      void haptic("success");
      setName("");
      onCreated(created.id);
    } catch (cause) {
      setError({ message: apiErrorText(cause, t, t("requestError")) });
    } finally {
      setPending(false);
    }
  }

  const ambient = (
    <>
      <ActivityBackdrop dark rich type={AMBIENT_KIND} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
        <ActivityHero dark type={AMBIENT_KIND} showSymbol={false} />
      </View>
    </>
  );

  return (
    <FormModalShell
      ambient={ambient}
      immersive
      notice={(top) =>
        error ? <ErrorToast error={error} onDismiss={dismissError} top={top} /> : null
      }
      visible={visible}
      onClose={onClose}
      onSave={() => void create()}
      pending={!valid}
      sheetTint={activityTint(AMBIENT_KIND, process.env.EXPO_OS === "ios" ? 0.6 : 1)}
      title={t("projectNewTitle")}
    >
      <GlassSection>
        <TextInput
          accessibilityLabel={t("projectName")}
          autoFocus
          editable={!pending}
          maxLength={NAME_MAX}
          onChangeText={setName}
          onSubmitEditing={() => void create()}
          placeholder={t("projectName")}
          placeholderTextColor={BACKDROP_INK.tertiaryLabel}
          returnKeyType="done"
          style={{
            color: BACKDROP_INK.label,
            fontSize: type.title.fontSize,
            fontWeight: "700",
            lineHeight: type.title.lineHeight,
            minHeight: 64,
            padding: space.lg,
          }}
          value={name}
        />
      </GlassSection>
    </FormModalShell>
  );
}
