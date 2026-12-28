import { Fragment, useState, useSyncExternalStore } from "react";
import {
  type AlertButton,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut, ZoomIn } from "react-native-reanimated";
import { InkTextInput } from "@/components/ink-text-input";
import { PressableFeedback, TapSurface } from "@/components/pressable-feedback";
import { WindowModal } from "@/components/window-modal";
import { type AlertRequest, currentAlert, dismissAlert, subscribeAlerts } from "@/lib/alert";
import { colors, motion, radius, space, type } from "@/theme";
import { rowShare } from "@/theme/row-share";

const WIDTH = 270;
/** Longer labels wrap at half the card's width, so UIKit stacks those buttons. */
const SIDE_BY_SIDE_CHARS = 12;

function buttonOrder(buttons: AlertButton[]): AlertButton[] {
  // UIKit puts Cancel on the leading side of a two-button alert.
  if (buttons.length !== 2 || buttons[0]?.style === "cancel") return buttons;
  return buttons[1]?.style === "cancel" ? [buttons[1], buttons[0]] : buttons;
}

function fitSideBySide(buttons: AlertButton[]): boolean {
  return (
    buttons.length === 2 &&
    buttons.every((button) => (button.text?.length ?? 0) <= SIDE_BY_SIDE_CHARS)
  );
}

// Read per render: Android colors resolve against the current scheme (theme/colors.ts).
const centered = () => ({ color: colors.label, textAlign: "center" }) as const;

function Divider({ vertical }: { vertical?: boolean }) {
  return (
    <View
      style={
        vertical
          ? { backgroundColor: colors.separator, width: StyleSheet.hairlineWidth }
          : { backgroundColor: colors.separator, height: StyleSheet.hairlineWidth }
      }
    />
  );
}

function AlertButtonView({ button, onPress }: { button: AlertButton; onPress: () => void }) {
  const color = button.style === "destructive" ? colors.destructiveText : colors.interactiveText;
  return (
    <PressableFeedback
      feedback="row"
      focusRadius={0}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        alignItems: "center",
        flexGrow: 1,
        justifyContent: "center",
        minHeight: 48,
        paddingHorizontal: space.md,
      }}
    >
      <Text
        style={[
          type.body,
          { color, fontWeight: button.style === "cancel" ? "600" : "400", textAlign: "center" },
        ]}
        numberOfLines={2}
      >
        {button.text}
      </Text>
    </PressableFeedback>
  );
}

function AlertCard({ request }: { request: AlertRequest }) {
  const ordered = buttonOrder(request.buttons);
  const horizontal = fitSideBySide(ordered);
  // Stacked, UIKit puts Cancel last.
  const buttons = horizontal
    ? ordered
    : [...ordered].sort((a, b) => Number(a.style === "cancel") - Number(b.style === "cancel"));
  const cancel = request.buttons.find((button) => button.style === "cancel");

  const [draft, setDraft] = useState("");
  const answer = (button?: AlertButton) => {
    dismissAlert(request.id);
    (button?.onPress as ((value?: string) => void) | undefined)?.(
      request.input ? draft : undefined,
    );
  };
  // Android's Alert is dismissible only when asked; back falls back to Cancel.
  const dismiss = () => {
    if (cancel) answer(cancel);
    else if (request.options?.cancelable) {
      dismissAlert(request.id);
      request.options.onDismiss?.();
    }
  };

  return (
    <WindowModal
      transparent
      statusBarTranslucent
      visible
      animationType="none"
      onRequestClose={dismiss}
    >
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Animated.View
          entering={FadeIn.duration(motion.duration.fast)}
          exiting={FadeOut.duration(motion.duration.fast)}
          style={{
            alignItems: "center",
            backgroundColor: colors.scrim,
            flex: 1,
            justifyContent: "center",
            paddingVertical: space.xxxl,
          }}
        >
          <TapSurface
            accessible={false}
            onPress={request.options?.cancelable ? dismiss : undefined}
            style={{ ...absoluteFill }}
          />
          <Animated.View
            accessibilityViewIsModal
            entering={ZoomIn.duration(motion.duration.base)}
            style={{
              backgroundColor: colors.surface,
              borderCurve: "continuous",
              borderRadius: radius.container,
              flexShrink: 1,
              overflow: "hidden",
              width: WIDTH,
            }}
          >
            {/* #1906: only the text gives way, so the buttons stay in view at every text size. */}
            <ScrollView
              alwaysBounceVertical={false}
              contentContainerStyle={{ gap: space.xxs, padding: space.lg }}
              style={{ flexGrow: 0, flexShrink: 1 }}
              testID="alert-text"
            >
              <Text accessibilityRole="header" style={[type.headline, centered()]}>
                {request.title}
              </Text>
              {request.message ? (
                <Text style={[type.footnote, centered()]}>{request.message}</Text>
              ) : null}
            </ScrollView>
            {request.input ? (
              <InkTextInput
                autoFocus
                maxLength={120}
                onChangeText={setDraft}
                placeholder={request.input.placeholder}
                returnKeyType="done"
                style={{
                  ...type.body,
                  backgroundColor: colors.background,
                  borderColor: colors.separator,
                  borderRadius: radius.control,
                  borderWidth: StyleSheet.hairlineWidth,
                  color: colors.label,
                  marginBottom: space.lg,
                  marginHorizontal: space.lg,
                  paddingHorizontal: space.md,
                  paddingVertical: space.sm,
                }}
                value={draft}
              />
            ) : null}
            <Divider />
            <View style={{ flexDirection: horizontal ? "row" : "column" }}>
              {buttons.map((button, index) => (
                <Fragment key={button.text}>
                  {index > 0 ? <Divider vertical={horizontal} /> : null}
                  <View style={rowShare(horizontal)}>
                    <AlertButtonView button={button} onPress={() => answer(button)} />
                  </View>
                </Fragment>
              ))}
            </View>
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </WindowModal>
  );
}

const absoluteFill = { bottom: 0, left: 0, position: "absolute", right: 0, top: 0 } as const;

export function AlertHost() {
  const request = useSyncExternalStore(subscribeAlerts, currentAlert, currentAlert);
  return request ? <AlertCard key={request.id} request={request} /> : null;
}
