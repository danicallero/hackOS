import { Text, View } from "react-native";
import { BACKDROP_INK, InkContext } from "@/components/form-ink";
import { Section } from "@/components/native-ui";
import { PagedTutorial } from "@/components/paged-tutorial";
import { DetailRow, VisibilityToggle } from "@/components/profile-parts";
import { useLocale } from "@/lib/i18n";
import { colors, space, type } from "@/theme";

function noop() {}

function FieldExample({ visible }: { visible: boolean }) {
  const { t } = useLocale();
  return (
    <View style={{ gap: space.xs }}>
      <Text
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[type.headline, { color: colors.onBackdrop, paddingHorizontal: space.lg }]}
      >
        {t(visible ? "profileFieldVisible" : "profileFieldHidden")}
      </Text>
      <Section>
        <DetailRow
          dimmed={!visible}
          icon="hammer"
          label={t("directoryProject")}
          value="Rover"
          trailing={
            <VisibilityToggle visible={visible} label={t("directoryProject")} onChange={noop} />
          }
        />
      </Section>
    </View>
  );
}

/** #934 */
export function ProfileVisibilityTutorial({
  visible,
  onDismiss,
}: {
  visible: boolean;
  onDismiss: () => void;
}) {
  const { t } = useLocale();
  return (
    <PagedTutorial
      visible={visible}
      onDismiss={onDismiss}
      steps={[
        {
          key: "eye",
          symbol: "eye",
          art: "incognito",
          title: t("networkingTourEyeTitle"),
          body: t("networkingTourEyeBody"),
          example: (
            <InkContext.Provider value={BACKDROP_INK}>
              <View style={{ gap: space.lg }}>
                <FieldExample visible />
                <FieldExample visible={false} />
              </View>
            </InkContext.Provider>
          ),
        },
      ]}
    />
  );
}
