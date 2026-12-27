import { Platform, Text, View } from "react-native";
import { InkContext, PAGE_INK } from "@/components/form-ink";
import { ActionButton } from "@/components/native-ui";
import { SymbolView } from "@/components/symbol";
import { WindowModal } from "@/components/window-modal";
import { useLocale } from "@/lib/i18n";
import { colors, radius, space, type } from "@/theme";

/** Android has no system NFC sheet: this stands in for it while a read is open. */
export function NfcReadCard({
  visible,
  title,
  message,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  onCancel: () => void;
}) {
  const { t } = useLocale();
  return (
    <WindowModal
      transparent
      animationType="fade"
      visible={visible && Platform.OS === "android"}
      onRequestClose={onCancel}
    >
      <View
        style={{
          backgroundColor: colors.scrim,
          flex: 1,
          justifyContent: "center",
          padding: space.xxl,
        }}
      >
        <View
          accessibilityViewIsModal
          style={{
            alignItems: "center",
            backgroundColor: colors.background,
            borderCurve: "continuous",
            borderRadius: radius.sheet,
            gap: space.xxl,
            padding: space.xxl,
          }}
        >
          <SymbolView accessible={false} name="wave.3.right" size={48} tintColor={colors.accent} />
          <Text
            accessibilityRole="header"
            dynamicTypeRamp="title2"
            style={{ ...type.title2, color: colors.label, fontWeight: "700", textAlign: "center" }}
          >
            {title}
          </Text>
          <Text style={{ ...type.body, color: colors.secondaryLabel, textAlign: "center" }}>
            {message}
          </Text>
          <InkContext.Provider value={PAGE_INK}>
            <ActionButton
              label={t("cancel")}
              onPress={onCancel}
              style={{ alignSelf: "stretch" }}
              variant="quiet"
            />
          </InkContext.Provider>
        </View>
      </View>
    </WindowModal>
  );
}
