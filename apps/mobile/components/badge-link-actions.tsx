import { UI_TEST_IDS } from "@hackos/shared/ui-test-ids";
import { View } from "react-native";
import { MenuView } from "@/components/app-menu";
import { GlassCircle } from "@/components/glass-icon-button";
import { ActionButton, MenuTriggerIcon } from "@/components/native-ui";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useNfcSupported } from "@/lib/use-nfc-supported";

export interface ScanActionLabels {
  nfc: MessageKey;
  qr: MessageKey;
  manual: MessageKey;
  options: MessageKey;
}

const BADGE_LABELS: ScanActionLabels = {
  nfc: "personLinkBadgeNfc",
  qr: "personScanBadgeCode",
  manual: "personEnterBadgeCode",
  options: "personBadgeOptions",
};

/** #935. */
export const CONTACT_SCAN_LABELS: ScanActionLabels = {
  nfc: "diaryScanNfc",
  qr: "personScanBadgeCode",
  manual: "personEnterBadgeCode",
  options: "diaryScanOptions",
};

/**
 * R008: NFC is the direct primary action where supported; without it QR is. Shared by H22/H23 and
 * #935.
 */
export function BadgeLinkActions({
  onNfc,
  onAlternative,
  disabled,
  labels = BADGE_LABELS,
  help,
  testID = UI_TEST_IDS.scanner.linkBadge,
}: {
  onNfc: () => void;
  onAlternative: (method: "manual" | "qr") => void;
  disabled: boolean;
  labels?: ScanActionLabels;
  /** How the page works, which few people look for: last in the menu, not in the bar. */
  help?: { label: string; onPress: () => void };
  testID?: string;
}) {
  const { t } = useLocale();
  const nfcSupported = useNfcSupported();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <ActionButton
        glass
        variant="filled"
        testID={testID}
        icon={nfcSupported ? "wave.3.right" : "qrcode.viewfinder"}
        label={t(nfcSupported ? labels.nfc : labels.qr)}
        disabled={disabled}
        onPress={nfcSupported ? onNfc : () => onAlternative("qr")}
        style={{ flex: 1 }}
      />
      <MenuView
        accessibilityLabel={t(labels.options)}
        shouldOpenOnLongPress={false}
        actions={[
          {
            id: "qr",
            title: t(labels.qr),
            image: "qrcode.viewfinder",
            attributes: { disabled },
          },
          {
            id: "manual",
            title: t(labels.manual),
            image: "keyboard",
            attributes: { disabled },
          },
          ...(help
            ? [{ id: "help", title: help.label, image: "questionmark.circle" as const }]
            : []),
        ]}
        onPressAction={({ nativeEvent }) => {
          if (nativeEvent.event === "help") help?.onPress();
          if (!disabled && (nativeEvent.event === "manual" || nativeEvent.event === "qr"))
            onAlternative(nativeEvent.event);
        }}
      >
        <GlassCircle isInteractive={!disabled} size={50}>
          <MenuTriggerIcon
            icon="ellipsis"
            accessibilityLabel={t(labels.options)}
            disabled={disabled}
            size={50}
          />
        </GlassCircle>
      </MenuView>
    </View>
  );
}
