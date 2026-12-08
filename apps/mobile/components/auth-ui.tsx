import { Image } from "expo-image";
import {
  Children,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { useAuthFrameExtra } from "@/lib/auth-frame";
import { colors, radius, space, type } from "@/theme";

/**
 * The gutters and the frame's extra padding sit OUTSIDE the form's 440 pt cap. Put on the capped
 * View itself they ate its width: a book pose's ~416 pt crease padding left a 0 pt form (H4, H55).
 */
const formColumn = { alignSelf: "center", maxWidth: 440, width: "100%" } as const;

function AuthFooter({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <View style={{ paddingTop: 24 }}>{children}</View>;
}

function authGutters(extra: { left: number; right: number }) {
  return { paddingLeft: 24 + extra.left, paddingRight: 24 + extra.right };
}

/**
 * A form screen scrolls (`scrollable`), so the keyboard can never cover its button, and only
 * moves when the focused field would be hidden. A state screen is fixed and centered.
 */
export function AuthScreen({
  children,
  footer,
  scrollable = true,
}: {
  children: ReactNode;
  footer?: ReactNode;
  scrollable?: boolean;
}) {
  const safe = useSafeAreaInsets();
  const extra = useAuthFrameExtra();
  if (!scrollable) {
    return (
      <FixedAuthScreen extra={extra} footer={footer}>
        {children}
      </FixedAuthScreen>
    );
  }
  // The stack already pads the side column; "automatic" would inset the scroll content by the
  // horizontal safe area a second time (a foldable's column pushed the form far off-center), so
  // only the vertical safe area is added here.
  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{
        flexGrow: 1,
        ...authGutters(extra),
        paddingTop: safe.top + 40,
        paddingBottom: safe.bottom + 16,
      }}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
    >
      <View style={[formColumn, { flexGrow: 1 }]}>
        <View style={{ flexGrow: 1, gap: 24 }}>{children}</View>
        <AuthFooter>{footer}</AuthFooter>
      </View>
    </ScrollView>
  );
}

/**
 * Only the vertical safe area is applied: the stack already pads the side column, and a second
 * horizontal inset pushed the content off-center on a foldable.
 */
function FixedAuthScreen({
  children,
  footer,
  extra,
}: {
  children: ReactNode;
  footer?: ReactNode;
  extra: { left: number; right: number };
}) {
  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ backgroundColor: colors.background, flex: 1 }}>
      <TouchableWithoutFeedback accessible={false} onPress={Keyboard.dismiss}>
        <View style={{ flex: 1, paddingBottom: 16, paddingTop: 24, ...authGutters(extra) }}>
          <View style={[formColumn, { flex: 1 }]}>
            <View style={{ flex: 1, gap: 24, justifyContent: "center" }}>{children}</View>
            <AuthFooter>{footer}</AuthFooter>
          </View>
        </View>
      </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}

export function AuthHeader({
  title,
  description,
  context,
  icon,
  mark = false,
  align = "center",
}: {
  title: string;
  description?: string;
  context?: string;
  icon?: SymbolViewProps["name"];
  /** The app's mark above the title. */
  mark?: boolean;
  align?: "center" | "leading";
}) {
  const leading = align === "leading";
  return (
    <View style={{ alignItems: leading ? "flex-start" : "center", gap: 14 }}>
      {mark ? (
        <Image
          accessible={false}
          contentFit="contain"
          source={require("@/assets/images/iso.svg")}
          style={{ height: 72, marginBottom: 4, width: 82 }}
          tintColor={colors.label as string}
        />
      ) : null}
      {icon ? (
        <View
          style={{
            alignItems: "center",
            backgroundColor: colors.accent,
            borderCurve: "continuous",
            borderRadius: radius.container,
            justifyContent: "center",
            minHeight: 68,
            minWidth: 68,
          }}
        >
          <SymbolView name={icon} tintColor={colors.accentText} size={30} accessible={false} />
        </View>
      ) : null}
      <View style={{ alignItems: leading ? "flex-start" : "center", gap: 6 }}>
        {context ? (
          <Text
            selectable
            style={{
              color: colors.interactiveText,
              fontSize: type.subhead.fontSize,
              fontWeight: "600",
              textAlign: leading ? "left" : "center",
            }}
          >
            {context}
          </Text>
        ) : null}
        <Text
          selectable
          accessibilityRole="header"
          style={{
            color: colors.label,
            fontSize: leading ? type.largeTitle.fontSize : type.title.fontSize,
            fontWeight: "700",
            textAlign: leading ? "left" : "center",
          }}
        >
          {title}
        </Text>
        {description ? (
          <Text
            selectable
            style={{
              color: colors.secondaryLabel,
              fontSize: type.callout.fontSize,
              textAlign: leading ? "left" : "center",
            }}
          >
            {description}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** The card the fields of one form share, ruled between rows. */
export function AuthFieldGroup({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderCurve: "continuous",
        borderRadius: radius.container,
        overflow: "hidden",
      }}
    >
      {Children.toArray(children).map((child, index) => (
        <View
          key={(child as ReactElement).key}
          style={
            index > 0
              ? { borderTopColor: colors.separator, borderTopWidth: StyleSheet.hairlineWidth }
              : null
          }
        >
          {child}
        </View>
      ))}
    </View>
  );
}

export function AuthField({
  label,
  inputRef,
  error,
  showPasswordLabel,
  hidePasswordLabel,
  style,
  onBlur,
  onFocus,
  secureTextEntry,
  onChangeText,
  onEndEditing,
  ...props
}: TextInputProps & {
  label: string;
  inputRef?: RefObject<TextInput | null>;
  error?: string | null;
  showPasswordLabel?: string;
  hidePasswordLabel?: string;
}) {
  const [focused, setFocused] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const canRevealPassword = Boolean(secureTextEntry && showPasswordLabel && hidePasswordLabel);
  const fallbackRef = useRef<TextInput>(null);
  const nativeRef = inputRef ?? fallbackRef;
  const typedText = useRef("");
  const lastVisible = useRef(passwordVisible);

  // iOS empties a native field whose secureTextEntry flips. This input is uncontrolled (Password
  // AutoFill owns its text), so write the last known text back after the flip.
  useLayoutEffect(() => {
    if (lastVisible.current === passwordVisible) return;
    lastVisible.current = passwordVisible;
    nativeRef.current?.setNativeProps({ text: typedText.current });
  }, [passwordVisible, nativeRef]);

  const labelColor = error
    ? colors.destructive
    : focused
      ? colors.interactiveText
      : colors.secondaryLabel;

  return (
    // The whole row takes the tap; focus only recolors the label, so nothing ever shifts.
    <Pressable
      accessible={false}
      onPress={() => nativeRef.current?.focus()}
      style={{ flexDirection: "row", minHeight: 68, paddingLeft: space.lg }}
    >
      <View style={{ flex: 1, paddingTop: space.md }}>
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={{ color: labelColor, fontSize: type.footnote.fontSize, fontWeight: "600" }}
        >
          {label}
        </Text>
        <TextInput
          ref={nativeRef}
          accessibilityLabel={label}
          accessibilityHint={error ?? undefined}
          aria-invalid={Boolean(error)}
          placeholderTextColor={colors.secondaryLabel}
          selectionColor={colors.accent}
          secureTextEntry={secureTextEntry && !passwordVisible}
          style={[
            {
              color: colors.label,
              fontSize: type.body.fontSize,
              minHeight: 40,
              paddingVertical: space.sm,
            },
            style,
          ]}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onChangeText={(value) => {
            typedText.current = value;
            onChangeText?.(value);
          }}
          onEndEditing={(event) => {
            typedText.current = event.nativeEvent.text;
            onEndEditing?.(event);
          }}
          {...props}
        />
        {error ? (
          <Text
            selectable
            accessibilityRole="alert"
            style={{
              color: colors.destructive,
              fontSize: type.footnote.fontSize,
              paddingBottom: space.md,
            }}
          >
            {error}
          </Text>
        ) : null}
      </View>
      {canRevealPassword ? (
        <Pressable
          accessibilityLabel={passwordVisible ? hidePasswordLabel : showPasswordLabel}
          accessibilityRole="button"
          onPress={() => setPasswordVisible((visible) => !visible)}
          style={({ pressed }) => ({
            alignItems: "center",
            alignSelf: "stretch",
            justifyContent: "center",
            minWidth: 52,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <SymbolView
            accessible={false}
            name={passwordVisible ? "eye.slash" : "eye"}
            size={20}
            tintColor={colors.interactiveText}
            weight="medium"
          />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

export function AuthAlert({ message, testID }: { message: string; testID?: string }) {
  return (
    <View
      accessibilityRole="alert"
      testID={testID}
      style={{
        backgroundColor: colors.destructiveSurface,
        borderCurve: "continuous",
        borderRadius: radius.container,
        padding: 12,
      }}
    >
      <Text
        selectable
        style={{ color: colors.onDestructiveSurface, fontSize: type.compact.fontSize }}
      >
        {message}
      </Text>
    </View>
  );
}

export function AuthButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
}) {
  return (
    <PressableFeedback
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy }}
      disabled={disabled || busy}
      feedback="scale"
      haptic="light"
      onPress={onPress}
      testID={testID}
      style={{
        alignItems: "center",
        backgroundColor: colors.primaryAction,
        borderCurve: "continuous",
        borderRadius: radius.full,
        flexDirection: "row",
        gap: space.sm,
        justifyContent: "center",
        minHeight: 52,
        paddingHorizontal: space.lg,
      }}
    >
      {busy ? <AppActivityIndicator color={colors.primaryActionText} /> : null}
      <Text style={[type.body, { color: colors.primaryActionText, fontWeight: "700" }]}>
        {label}
      </Text>
    </PressableFeedback>
  );
}
