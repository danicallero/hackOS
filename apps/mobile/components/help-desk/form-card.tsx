import { type ReactNode, useCallback, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ActivityBackdrop, ActivityHero } from "@/components/activity-hero";
import { ErrorToast, type FormError } from "@/components/error-toast";
import { BACKDROP_INK, HeaderBackdropContext } from "@/components/form-ink";
import { IMMERSIVE_HEADER_BAND, ImmersiveHeader } from "@/components/form-modal-sections";
import { FloatingGlassButton } from "@/components/native-ui";
import { RisingCard } from "@/components/rising-card";
import { useLocale } from "@/lib/i18n";
import { useCardChromeTop, useSideInsets } from "@/lib/vertical-bar-edge";
import { useParticipantLayout } from "@/theme/layout-participant";
import { HELP_DESK_TINT, HelpGlassInk } from "./surface";

/**
 * H64: the help request's creator, in the format of the activity creator: a whole-screen card
 * that rises over the page on the help desk's wash, translucent grouped rows, Close and Send as
 * glass buttons and a rejected save as a toast. The route is a transparent modal, so closing
 * animates the card away before the route pops.
 */
export function HelpFormCard({
  title,
  saveLabel,
  saveDisabled,
  saving,
  dirty,
  error,
  onClose,
  onSave,
  children,
}: {
  title: string;
  saveLabel: string;
  saveDisabled: boolean;
  saving: boolean;
  /** Unsaved input: closing then goes through the route's discard confirmation, not the slide. */
  dirty: boolean;
  error: FormError | null;
  /** Leaves the route. */
  onClose: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const side = useSideInsets();
  const insets = useSafeAreaInsets();
  const chromeTop = useCardChromeTop();
  const readable = useParticipantLayout("form", true);
  const [closing, setClosing] = useState(false);
  const [dismissedError, setDismissedError] = useState<FormError | null>(null);
  const dismiss = useCallback(() => (dirty ? onClose() : setClosing(true)), [dirty, onClose]);
  const shownError = error && error !== dismissedError ? error : null;
  return (
    <RisingCard closing={closing} onClosed={onClose} onDismiss={dismiss}>
      <View style={{ flex: 1 }}>
        <ActivityBackdrop dark rich type={HELP_DESK_TINT} />
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
          <ActivityHero dark showSymbol={false} type={HELP_DESK_TINT} />
        </View>
        <View style={StyleSheet.absoluteFill}>
          <ScrollView
            alwaysBounceVertical
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={{
              ...readable.content,
              gap: 22,
              paddingBottom: Math.max(32, insets.bottom + 16),
              paddingLeft: 16 + side.left,
              paddingRight: 16 + side.right,
              paddingTop: chromeTop + IMMERSIVE_HEADER_BAND,
            }}
            contentInsetAdjustmentBehavior="never"
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
          >
            <HelpGlassInk>{children}</HelpGlassInk>
          </ScrollView>
          <HeaderBackdropContext.Provider
            value={<ActivityBackdrop dark rich type={HELP_DESK_TINT} />}
          >
            <ImmersiveHeader ink={BACKDROP_INK} title={title} top={chromeTop} />
          </HeaderBackdropContext.Provider>
          <FloatingGlassButton
            accessibilityLabel={t("cancel")}
            colorScheme="dark"
            icon="xmark"
            onPress={dismiss}
            side="left"
            tintColor={BACKDROP_INK.label}
            top={chromeTop}
          />
          <FloatingGlassButton
            accessibilityLabel={saveLabel}
            accessibilityState={{ busy: saving }}
            colorScheme="dark"
            disabled={saveDisabled}
            icon="checkmark"
            onPress={onSave}
            side="right"
            tintColor={BACKDROP_INK.label}
            top={chromeTop}
          />
          {shownError ? (
            <ErrorToast
              error={shownError}
              onDismiss={() => setDismissedError(shownError)}
              top={chromeTop + 44 + 12}
            />
          ) : null}
        </View>
      </View>
    </RisingCard>
  );
}
