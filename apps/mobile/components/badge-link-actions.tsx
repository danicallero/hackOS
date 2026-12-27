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

/** The circle beside the scan button. */
export const SCAN_OPTIONS_SIZE = 50;

/**
 * R008: NFC is the direct primary action where supported; without it QR is. Shared by H22/H23 and
 * #935.
 */
export function BadgeLinkActions({
  onNfc,
  onAlternative,
  disabled,
  labels = BADGE_LABELS,
  testID = UI_TEST_IDS.scanner.linkBadge,
}: {
  onNfc: () => void;
  onAlternative: (method: "manual" | "qr") => void;
  disabled: boolean;
  labels?: ScanActionLabels;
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
        ]}
        onPressAction={({ nativeEvent }) => {
          if (!disabled && (nativeEvent.event === "manual" || nativeEvent.event === "qr"))
            onAlternative(nativeEvent.event);
        }}
      >
        <GlassCircle isInteractive={!disabled} size={SCAN_OPTIONS_SIZE}>
          <MenuTriggerIcon
            icon="ellipsis"
            accessibilityLabel={t(labels.options)}
            disabled={disabled}
            size={SCAN_OPTIONS_SIZE}
          />
        </GlassCircle>
      </MenuView>
    </View>
  );
}
