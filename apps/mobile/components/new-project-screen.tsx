import { Stack, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { isRealLiquidGlassAvailable } from "@/components/glass-view";
import { HeaderLeading } from "@/components/header-leading";
import { Section } from "@/components/native-ui";
import { CircleButton } from "@/components/project-ui";
import { RequestFeedback } from "@/components/RequestFeedback";
import { apiFetch } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { useLocale } from "@/lib/i18n";
import { projectMutation } from "@/lib/projects";
import { colors, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

const NAME_MAX = 80;

/** H19: a modal sheet with the Cancel / Create pattern; the name field is focused on open. */
export function NewProjectScreen() {
  const { t } = useLocale();
  const readable = useParticipantLayout("form");
  const router = useRouter();
  const navigation = useNavigation();
  const [name, setName] = useState("");
  const [canCreate, setCanCreate] = useState(false);
  const [checking, setChecking] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const load = useCallback(async () => {
    setChecking(true);
    try {
      const result = await apiFetch<{ canCreate: boolean }>("/api/me/projects");
      setCanCreate(result.canCreate);
      setLoadError(null);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause : new Error(String(cause)));
    } finally {
      setChecking(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const glass = isRealLiquidGlassAvailable();
  const valid = name.trim().length > 0 && canCreate && !busy && !checking && !loadError;
  async function create() {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const created = await projectMutation<{ id: number }>("/api/me/projects", "POST", {
        name: name.trim(),
      });
      void haptic("success");
      // H19: replace the sheet atomically; back then push races the native dismissal.
      router.replace(`/projects/${created.id}`);
    } catch (cause) {
      setError(cause as Error);
      setBusy(false);
    }
  }
  useLayoutEffect(() => {
    navigation.setOptions({
      headerStyle: { backgroundColor: colors.background },
      headerShadowVisible: false,
      headerLeft: glass
        ? undefined
        : () => (
            <HeaderLeading>
              <CircleButton icon="xmark" label={t("cancel")} onPress={() => router.back()} />
            </HeaderLeading>
          ),
      headerRight: glass
        ? undefined
        : () => (
            <CircleButton
              icon="checkmark"
              label={t("projectCreate")}
              disabled={!valid}
              onPress={() => void create()}
            />
          ),
    });
  });
  return (
    <>
      {glass ? (
        <>
          <Stack.Toolbar placement="left">
            <Stack.Toolbar.Button
              icon="xmark"
              accessibilityLabel={t("cancel")}
              onPress={() => router.back()}
            />
          </Stack.Toolbar>
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button
              icon="checkmark"
              accessibilityLabel={t("projectCreate")}
              disabled={!valid}
              onPress={() => void create()}
            />
          </Stack.Toolbar>
        </>
      ) : null}
      <ScrollView
        alwaysBounceVertical
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 16, paddingVertical: 16, ...readable.content }}
        style={{ backgroundColor: colors.background }}
      >
        {checking ? <RequestFeedback loading compact /> : null}
        {loadError ? (
          <RequestFeedback error={loadError} onRetry={() => void load()} retrying={checking} />
        ) : null}
        {busy ? <RequestFeedback loading compact /> : null}
        <Section footer={!canCreate && !checking && !loadError ? t("projectLocked") : undefined}>
          <View style={{ minHeight: 56, justifyContent: "center", paddingHorizontal: 16 }}>
            <TextInput
              accessibilityLabel={t("projectName")}
              autoFocus
              editable={!busy && canCreate}
              maxLength={NAME_MAX}
              onChangeText={setName}
              onSubmitEditing={() => void create()}
              placeholder={t("projectName")}
              placeholderTextColor={colors.tertiaryLabel}
              returnKeyType="done"
              style={{
                color: colors.label,
                fontSize: type.body.fontSize,
                minHeight: 44,
                padding: 0,
              }}
              value={name}
            />
          </View>
        </Section>
        {error ? (
          <RequestFeedback error={error} onRetry={() => void create()} retrying={busy} />
        ) : null}
      </ScrollView>
    </>
  );
}
