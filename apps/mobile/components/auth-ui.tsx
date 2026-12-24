import {
  Children,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useEffect,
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
  useWindowDimensions,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Reanimated, {
  FadeIn,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  FadeOutLeft,
  FadeOutRight,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { EmptyArt } from "@/components/empty-art";
import { FixedLayout } from "@/components/fixed-layout";
import { BACKDROP_INK, InkContext, useInk } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { useAuthFrameExtra } from "@/lib/auth-frame";
import type { EmptyArtKind } from "@/lib/brand-artwork";
import { haptic } from "@/lib/haptics";
import { colors, radius, space, type } from "@/theme";

/**
 * The gutters and the frame's extra padding sit OUTSIDE the form's 440 pt cap. Put on the capped
 * View itself they ate its width: a book pose's ~416 pt crease padding left a 0 pt form (H4, H55).
 */
const formColumn = { alignSelf: "center", maxWidth: 440, width: "100%" } as const;

const FLOW_FOOTER_HEIGHT = 120;

function AuthFooter({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <View style={{ paddingTop: 24 }}>{children}</View>;
}

function authGutters(extra: { left: number; right: number }) {
  return { paddingLeft: 24 + extra.left, paddingRight: 24 + extra.right };
}

/** Scrollable forms keep the keyboard from covering the button. */
export function AuthScreen({
  children,
  footer,
  scrollable = true,
  backdrop = false,
  toast,
  from = "right",
  onSwipeBack,
}: {
  children: ReactNode;
  footer?: ReactNode;
  scrollable?: boolean;
  /** H4. */
  backdrop?: boolean;
  toast?: ReactNode;
  from?: "left" | "right";
  /** Dragging the content to the right goes back, as in any iOS push. */
  onSwipeBack?: () => void;
}) {
  const safe = useSafeAreaInsets();
  const extra = useAuthFrameExtra();
  const { height: windowHeight } = useWindowDimensions();
  if (!scrollable) {
    const fixed = (
      <FixedAuthScreen extra={extra} footer={footer}>
        {children}
      </FixedAuthScreen>
    );
    return backdrop ? (
      <AuthStage from={from} onSwipeBack={onSwipeBack}>
        {fixed}
      </AuthStage>
    ) : (
      fixed
    );
  }
  // The stack already pads the side column; "automatic" would inset the scroll content by the
  // horizontal safe area a second time (a foldable's column pushed the form far off-center), so
  // only the vertical safe area is added here.
  const form = (
    <ScrollView
      alwaysBounceVertical={false}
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
      style={{ backgroundColor: backdrop ? colors.transparent : colors.background }}
    >
      <View style={[formColumn, { flexGrow: 1 }]}>
        {backdrop ? (
          // Hung from the bottom over a footer of one height, so each screen's button and link
          // land where the previous screen's were.
          <>
            <View style={{ flexGrow: 1, gap: 28, justifyContent: "flex-end" }}>{children}</View>
            <View style={{ height: windowHeight * 0.14 }} />
            <View style={{ justifyContent: "flex-end", minHeight: FLOW_FOOTER_HEIGHT }}>
              {footer}
            </View>
          </>
        ) : (
          <>
            <View style={{ flexGrow: 1, gap: 28, justifyContent: "center" }}>{children}</View>
            <AuthFooter>{footer}</AuthFooter>
          </>
        )}
      </View>
    </ScrollView>
  );
  return backdrop ? (
    <AuthStage from={from} onSwipeBack={onSwipeBack}>
      {form}
      {toast}
    </AuthStage>
  ) : (
    form
  );
}

function AuthStage({
  children,
  from,
  onSwipeBack,
}: {
  children: ReactNode;
  from: "left" | "right";
  onSwipeBack?: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const offset = useSharedValue(0);
  const drag = Gesture.Pan()
    .enabled(Boolean(onSwipeBack))
    .activeOffsetX(16)
    .failOffsetY([-12, 12])
    .onUpdate(({ translationX }) => {
      offset.value = Math.max(0, translationX);
    })
    .onEnd(({ translationX, velocityX }) => {
      if (onSwipeBack && (translationX > width / 3 || velocityX > 600)) {
        offset.value = withTiming(width, { duration: 200 });
        runOnJS(onSwipeBack)();
      } else {
        offset.value = withSpring(0, { dampingRatio: 1, duration: 300, velocity: velocityX });
      }
    });
  const follow = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));
  const [entering, exiting] = reducedMotion
    ? [FadeIn, FadeOut]
    : from === "left"
      ? [FadeInLeft, FadeOutLeft]
      : [FadeInRight, FadeOutRight];
  return (
    <InkContext.Provider value={BACKDROP_INK}>
      <GestureDetector gesture={drag}>
        <Reanimated.View
          entering={entering?.duration(320)}
          exiting={exiting?.duration(220)}
          style={{ flex: 1 }}
        >
          <Reanimated.View style={[{ flex: 1 }, follow]}>{children}</Reanimated.View>
        </Reanimated.View>
      </GestureDetector>
    </InkContext.Provider>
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
  const ink = useInk();
  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      style={{ backgroundColor: ink.scheme ? colors.transparent : colors.background, flex: 1 }}
    >
      <FixedLayout>
        <TouchableWithoutFeedback accessible={false} onPress={Keyboard.dismiss}>
          <View style={{ flexGrow: 1, paddingBottom: 16, paddingTop: 24, ...authGutters(extra) }}>
            <View style={[formColumn, { flexGrow: 1 }]}>
              <View style={{ flexGrow: 1, gap: 24, justifyContent: "center" }}>{children}</View>
              <AuthFooter>{footer}</AuthFooter>
            </View>
          </View>
        </TouchableWithoutFeedback>
      </FixedLayout>
    </SafeAreaView>
  );
}

export function AuthHeader({
  title,
  description,
  context,
  icon,
  art,
  align = "center",
}: {
  title: string;
  description?: string;
  context?: string;
  icon?: SymbolViewProps["name"];
  art?: EmptyArtKind;
  align?: "center" | "leading";
}) {
  const ink = useInk();
  const leading = align === "leading";
  return (
    <View style={{ alignItems: leading ? "flex-start" : "center", gap: 14 }}>
      <EmptyArt
        kind={art}
        fallback={
          icon ? (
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
          ) : null
        }
      />
      <View style={{ alignItems: leading ? "flex-start" : "center", gap: 6 }}>
        {context ? (
          <Text
            selectable
            style={{
              color: ink.scheme ? ink.secondaryLabel : colors.interactiveText,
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
          dynamicTypeRamp="largeTitle"
          style={{
            color: ink.label,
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
              color: ink.secondaryLabel,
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

/** Each new rejection shakes what it is applied to, like a wrong passcode, with an error haptic. */
export function useRejectionShake(rejections: number) {
  const reducedMotion = useReducedMotion();
  const offset = useSharedValue(0);
  useEffect(() => {
    if (!rejections) return;
    void haptic("error");
    if (reducedMotion) {
      offset.value = 0;
      return;
    }
    offset.value = withSequence(
      ...[-14, 12, -9, 6, -3, 0].map((toValue) => withTiming(toValue, { duration: 55 })),
    );
  }, [rejections, offset, reducedMotion]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));
}

const FIELD_TEXT_INSET = space.lg + 22 + space.md;

export function AuthFieldGroup({
  children,
  rejections = 0,
}: {
  children: ReactNode;
  rejections?: number;
}) {
  const shake = useRejectionShake(rejections);
  const ink = useInk();
  return (
    <Reanimated.View
      style={[
        {
          backgroundColor: ink.card,
          borderCurve: "continuous",
          borderRadius: radius.container,
          overflow: "hidden",
        },
        shake,
      ]}
    >
      {Children.toArray(children).map((child, index) => (
        <View key={(child as ReactElement).key}>
          {index > 0 ? (
            <View
              style={{
                backgroundColor: ink.separator,
                height: StyleSheet.hairlineWidth,
                marginLeft: FIELD_TEXT_INSET,
              }}
            />
          ) : null}
          {child}
        </View>
      ))}
    </Reanimated.View>
  );
}

export function AuthField({
  label,
  icon,
  inputRef,
  error,
  invalid = false,
  showPasswordLabel,
  hidePasswordLabel,
  style,
  secureTextEntry,
  onChangeText,
  onEndEditing,
  ...props
}: TextInputProps & {
  label: string;
  icon: SymbolViewProps["name"];
  inputRef?: RefObject<TextInput | null>;
  error?: string | null;
  /** Rejected by the server, which does not say which field was wrong. */
  invalid?: boolean;
  showPasswordLabel?: string;
  hidePasswordLabel?: string;
}) {
  const ink = useInk();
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

  const errorColor = ink.scheme ? colors.onBackdropDestructive : colors.destructive;

  return (
    // The whole row takes the tap, and nothing in it moves with focus or typing.
    <Pressable
      accessible={false}
      onPress={() => nativeRef.current?.focus()}
      style={{ flexDirection: "row", minHeight: 56, paddingLeft: space.lg }}
    >
      <View style={{ justifyContent: "center", height: 56, marginRight: space.md, width: 22 }}>
        <SymbolView
          accessible={false}
          name={icon}
          size={19}
          tintColor={error || invalid ? errorColor : ink.secondaryLabel}
        />
      </View>
      <View style={{ flex: 1 }}>
        <TextInput
          ref={nativeRef}
          accessibilityLabel={label}
          accessibilityHint={error ?? undefined}
          aria-invalid={Boolean(error) || invalid}
          keyboardAppearance={ink.scheme}
          placeholder={label}
          placeholderTextColor={ink.tertiaryLabel}
          selectionColor={ink.scheme ? ink.label : colors.accent}
          secureTextEntry={secureTextEntry && !passwordVisible}
          style={[
            {
              color: ink.label,
              fontSize: type.body.fontSize,
              minHeight: 56,
            },
            style,
          ]}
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
              color: errorColor,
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
            tintColor={ink.secondaryLabel}
            weight="medium"
          />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

export function AuthAlert({ message, testID }: { message: string; testID?: string }) {
  const ink = useInk();
  return (
    <View
      accessibilityRole="alert"
      testID={testID}
      style={{
        alignItems: "center",
        backgroundColor: ink.scheme ? ink.card : colors.hover,
        borderCurve: "continuous",
        borderRadius: radius.container,
        flexDirection: "row",
        gap: 8,
        padding: 12,
      }}
    >
      <SymbolView
        name="exclamationmark.circle.fill"
        size={14}
        tintColor={ink.scheme ? colors.onBackdropDestructive : colors.destructive}
        accessible={false}
      />
      <Text
        selectable
        style={{
          color: ink.scheme ? colors.onBackdropDestructive : colors.label,
          flex: 1,
          fontSize: type.compact.fontSize,
        }}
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
  destructive = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  destructive?: boolean;
  testID?: string;
}) {
  const inverted = Boolean(useInk().scheme);
  const background = inverted ? colors.onBackdrop : colors.primaryAction;
  const foreground = destructive
    ? colors.destructiveFill
    : inverted
      ? colors.onBackdropInverse
      : colors.primaryActionText;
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
        backgroundColor: background,
        borderCurve: "continuous",
        borderRadius: radius.full,
        flexDirection: "row",
        gap: space.sm,
        justifyContent: "center",
        minHeight: 52,
        paddingHorizontal: space.lg,
        paddingVertical: space.sm,
      }}
    >
      {busy ? <AppActivityIndicator color={foreground} /> : null}
      <Text
        style={[
          type.body,
          { color: foreground, flexShrink: 1, fontWeight: "700", textAlign: "center" },
        ]}
      >
        {label}
      </Text>
    </PressableFeedback>
  );
}

export function AuthLink({
  label,
  onPress,
  role = "link",
  disabled,
}: {
  label: string;
  onPress: () => void;
  role?: "link" | "button";
  disabled?: boolean;
}) {
  const ink = useInk();
  return (
    <PressableFeedback
      accessibilityLabel={label}
      accessibilityRole={role}
      disabled={disabled}
      feedback="opacity"
      onPress={onPress}
      style={{ alignSelf: "center", justifyContent: "center", minHeight: 44, paddingHorizontal: 4 }}
    >
      <Text
        style={{
          color: ink.scheme ? ink.secondaryLabel : colors.interactiveText,
          fontSize: type.subhead.fontSize,
          fontWeight: "600",
        }}
      >
        {label}
      </Text>
    </PressableFeedback>
  );
}
