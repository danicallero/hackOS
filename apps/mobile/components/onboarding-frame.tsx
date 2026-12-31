import { guidePath } from "@hackos/shared/guided-profile";
import type { OnboardingStatus, OnboardingStep } from "@hackos/shared/onboarding";
import { Image } from "expo-image";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ScrollView, Text, View } from "react-native";
import Animated, { FadeInLeft, FadeInRight } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuthLink } from "@/components/auth-ui";
import { DriftingSymbol } from "@/components/drifting-symbol";
import { dockClearance, FloatingDock } from "@/components/floating-dock";
import { BACKDROP_INK, useInk } from "@/components/form-ink";
import { KeyboardRoomView } from "@/components/keyboard-room-view";
import { PressableFeedback } from "@/components/pressable-feedback";
import { RequestFeedback } from "@/components/RequestFeedback";
import { useScrollBleed } from "@/components/side-bleed";
import { StepNavigationRow } from "@/components/step-navigation-row";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { ApiError } from "@/lib/api";
import { BRAND_EVENT_LOCKUP } from "@/lib/brand-artwork";
import { haptic } from "@/lib/haptics";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { markDeviceStep, readGuidePart, saveGuidePart } from "@/lib/onboarding-device";
import { decideStep } from "@/lib/onboarding-journey";
import { toError } from "@/lib/to-error";
import { useEndAboveKeyboard, useKeyboardOpen } from "@/lib/use-keyboard-open";
import { colors, radius, space, type } from "@/theme";
import { useParticipantLayout } from "@/theme/layout-participant";

export const PhaseFractionContext = createContext<(fraction: number | null) => void>(() => {});

export const PageContext = createContext<{
  wash: string;
  deferrable: ReadonlySet<OnboardingStep>;
  dragging: boolean;
  decided: Map<OnboardingStep, OnboardingStatus>;
  forward: boolean;
  /** Which way the next page comes in. */
  turn: (forward: boolean) => void;
  back: (() => void) | undefined;
  symbol: SymbolViewProps["name"];
  title: string;
  progress: ReactNode;
} | null>(null);

export interface DockAction {
  label: string;
  consequence?: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}

/** Disabled until the step can be finished; the postpone link hides while typing. */
export function Dock({
  primary,
  secondary,
  later,
  onBack,
  children,
}: {
  primary?: DockAction;
  secondary?: DockAction;
  later?: Pick<DockAction, "onPress" | "disabled">;
  onBack?: () => void;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const page = useContext(PageContext);
  const back = onBack ?? page?.back;
  const typing = useKeyboardOpen();
  return (
    <View style={{ gap: space.xs }}>
      {children}
      {later && !typing ? <AuthLink role="button" label={t("onboardingLater")} {...later} /> : null}
      {primary && page ? (
        <StepNavigationRow
          secondary={secondary}
          back={back ? { label: t("back"), onPress: back } : undefined}
          primary={primary}
        />
      ) : null}
    </View>
  );
}

export function ChoiceCard({
  label,
  consequence,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  consequence?: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const ink = selected ? colors.onBackdropInverse : colors.onBackdrop;
  return (
    <PressableFeedback
      accessibilityLabel={label}
      accessibilityHint={consequence}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      feedback="scale"
      haptic="light"
      onPress={onPress}
      style={{
        alignItems: "center",
        backgroundColor: selected ? colors.onBackdrop : colors.onBackdropCard,
        borderCurve: "continuous",
        borderRadius: radius.container,
        flexDirection: "row",
        gap: space.md,
        minHeight: 54,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ ...type.subhead, color: ink, fontWeight: "600" }}>{label}</Text>
        {consequence ? (
          <Text
            style={{
              ...type.footnote,
              color: selected ? colors.onBackdropInverse : BACKDROP_INK.secondaryLabel,
            }}
          >
            {consequence}
          </Text>
        ) : null}
      </View>
      <SymbolView
        accessible={false}
        name={selected ? "checkmark.circle.fill" : "circle"}
        size={22}
        tintColor={ink}
      />
    </PressableFeedback>
  );
}

function Choices({ children }: { children: ReactNode }) {
  return (
    <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
      {children}
    </View>
  );
}

export function Lead({ text }: { text: MessageKey }) {
  const { t } = useLocale();
  return (
    <Text selectable style={{ ...type.callout, color: BACKDROP_INK.secondaryLabel }}>
      {t(text)}
    </Text>
  );
}

export function StepPage({
  title,
  question,
  children,
  actions,
}: {
  /** A step of several pages asks its own question on each. */
  title?: string;
  question?: { n: number; total: number };
  children: ReactNode;
  actions: ReactNode;
}) {
  const { t } = useLocale();
  const page = useContext(PageContext);
  const readable = useParticipantLayout("form", true);
  const bleed = useScrollBleed();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);
  const onLayout = useEndAboveKeyboard(scroll);
  const [dockHeight, setDockHeight] = useState(0);
  const heading = useRef<Text>(null);
  // The page replaces the one whose button was pressed, so a screen reader starts at its question.
  useEffect(() => {
    if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, "focus");
  }, []);
  if (!page) return null;
  return (
    <KeyboardRoomView rest={Math.max(space.lg, insets.bottom) - space.sm} style={{ flex: 1 }}>
      {/* Absolute children ignore the keyboard padding, so the dock hangs from a view that shrinks. */}
      <View style={{ flex: 1 }}>
        <ScrollView
          testID="onboarding-step"
          ref={scroll}
          onLayout={onLayout}
          scrollEnabled={!page.dragging}
          alwaysBounceVertical={false}
          contentInsetAdjustmentBehavior="never"
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          style={bleed.scroll}
          contentContainerStyle={{
            gap: space.xxl,
            ...bleed.column(readable.content),
            paddingBottom: dockClearance(dockHeight),
            paddingTop: insets.top + space.lg,
          }}
        >
          <DriftingSymbol name={page.symbol} top={insets.top + 8} />
          <EventLockup />
          <Animated.View
            entering={(page.forward ? FadeInRight : FadeInLeft).duration(320)}
            style={{ gap: space.xxl }}
          >
            <Text
              ref={heading}
              testID="onboarding-title"
              accessibilityRole="header"
              selectable
              dynamicTypeRamp="largeTitle"
              style={{
                color: colors.onBackdrop,
                fontSize: type.largeTitle.fontSize,
                fontWeight: "700",
              }}
            >
              {title ?? page.title}
            </Text>
            {question ? (
              <View style={{ gap: space.sm }}>
                {page.progress}
                <Text style={{ ...type.footnote, color: BACKDROP_INK.secondaryLabel }}>
                  {t("onboardingQuestionOf", {
                    n: String(question.n),
                    total: String(question.total),
                  })}
                </Text>
              </View>
            ) : (
              page.progress
            )}
            {children}
          </Animated.View>
        </ScrollView>
        <FloatingDock
          wash={page.wash}
          height={dockHeight}
          onHeight={setDockHeight}
          style={{
            ...readable.content,
            gap: space.xs,
            paddingBottom: space.sm,
            paddingTop: space.sm,
          }}
        >
          {actions}
        </FloatingDock>
      </View>
    </KeyboardRoomView>
  );
}

function EventLockup() {
  const { source, width, height, label } = BRAND_EVENT_LOCKUP;
  const tall = 32;
  return (
    <Image
      accessibilityLabel={label}
      accessible
      contentFit="contain"
      source={source}
      style={{ height: tall, width: (tall * width) / height }}
      tintColor={colors.onBackdrop as string}
    />
  );
}

export function Progress({
  count,
  index,
  fraction,
}: {
  count: number;
  index: number;
  fraction: number;
}) {
  const { t } = useLocale();
  return (
    <View
      accessibilityLabel={t("onboardingStepOf", { n: String(index + 1), total: String(count) })}
      accessible
      style={{ flexDirection: "row", gap: space.sm }}
    >
      {Array.from({ length: count }, (_, position) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length segments, no reordering.
          key={position}
          style={{
            backgroundColor: colors.onBackdropSeparator,
            borderRadius: radius.full,
            flex: 1,
            height: 5,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              backgroundColor: colors.onBackdrop,
              height: 5,
              width: `${position < index ? 100 : position === index ? fraction * 100 : 0}%`,
            }}
          />
        </View>
      ))}
    </View>
  );
}

export function PointRow({
  icon,
  title,
  body,
}: {
  icon: SymbolViewProps["name"];
  title: string;
  body?: string;
}) {
  return (
    <View style={{ flexDirection: "row", gap: space.lg }}>
      <View style={{ alignItems: "center", paddingTop: 2, width: 30 }}>
        <SymbolView name={icon} tintColor={colors.onBackdrop} size={24} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          selectable
          style={{ color: colors.onBackdrop, fontSize: type.body.fontSize, fontWeight: "600" }}
        >
          {title}
        </Text>
        {body ? (
          <Text
            selectable
            style={{ color: BACKDROP_INK.secondaryLabel, fontSize: type.subhead.fontSize }}
          >
            {body}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function Points({ children }: { children: ReactNode }) {
  const ink = useInk();
  return (
    <View
      style={{
        backgroundColor: ink.glass,
        borderCurve: "continuous",
        borderRadius: radius.container,
        gap: space.xl,
        padding: space.xl,
      }}
    >
      {children}
    </View>
  );
}

export interface Point {
  icon: SymbolViewProps["name"];
  title: MessageKey;
  body?: MessageKey;
}

export function PointList({ points }: { points: Point[] }) {
  const { t } = useLocale();
  return (
    <Points>
      {points.map((point) => (
        <PointRow
          key={point.title}
          icon={point.icon}
          title={t(point.title)}
          body={point.body && t(point.body)}
        />
      ))}
    </Points>
  );
}

export function Why({
  title,
  points,
  choices,
  actions,
}: {
  title: string;
  points: Point[];
  choices: ReactNode;
  actions: ReactNode;
}) {
  return (
    <StepPage title={title} actions={actions}>
      <PointList points={points} />
      <Choices>{choices}</Choices>
    </StepPage>
  );
}

const ANSWERED = { complete: "completed", skip: "skipped", decline: "declined" } as const;

/** A closed step takes only a change of mind. */
function changesAnswer(answered: OnboardingStatus | undefined, action: keyof typeof ANSWERED) {
  if (!answered) return true;
  return action !== "skip" && answered !== ANSWERED[action];
}

/** Already decided elsewhere (409), or switched off meanwhile (404): nothing left to ask, move on. */
async function decideOnce(...decision: Parameters<typeof decideStep>) {
  try {
    await decideStep(...decision);
  } catch (cause) {
    if (!(cause instanceof ApiError && (cause.status === 409 || cause.status === 404))) throw cause;
  }
}

export function useDecide(step: OnboardingStep, onDone: () => void) {
  const { me } = useMeContext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const page = useContext(PageContext);
  const decided = page?.decided;
  /** Goes on once `task` ends, unless it answers false: there is something to read here first. */
  async function run(task: () => Promise<unknown>, then: () => void = onDone) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if ((await task()) !== false) then();
    } catch (cause) {
      setError(toError(cause));
    } finally {
      setBusy(false);
    }
  }
  async function record(action: keyof typeof ANSWERED) {
    const answered = decided?.get(step);
    if (changesAnswer(answered, action)) await decideOnce(step, action);
    decided?.set(step, ANSWERED[action]);
    if (!me) return;
    if (step === "notifications") await markDeviceStep(me.id, "notifications");
    // Just entered here: nothing to read back.
    if (step === "dietary") await markDeviceStep(me.id, "dietary_review");
  }
  async function postpone() {
    if (!decided?.has(step)) await decideOnce(step, "defer");
  }
  const exitAfter = (before?: () => Promise<unknown>) =>
    page?.deferrable.has(step)
      ? {
          disabled: busy,
          onPress: () =>
            void run(async () => {
              await before?.();
              await postpone();
            }),
        }
      : undefined;
  return {
    busy,
    error,
    run,
    record,
    postpone,
    exit: exitAfter(),
    exitAfter,
    answer: (action: keyof typeof ANSWERED, before?: () => Promise<unknown>) =>
      run(async () => {
        await before?.();
        await record(action);
      }),
  };
}

/**
 * H55, H61: the pages of a step with several, by each way through it. The place is kept on this
 * phone, so leaving halfway comes back to it; the first page is the start and is not kept.
 */
export function useGuide<Part extends string>(
  guide: string,
  ...paths: readonly (readonly Part[])[]
) {
  const { me } = useMeContext();
  const page = useContext(PageContext);
  const reportFraction = useContext(PhaseFractionContext);
  const userId = me?.id;
  const [kept, setKept] = useState<string | null>();
  useEffect(() => {
    if (userId === undefined) return;
    let active = true;
    void readGuidePart(userId, guide).then((part) => active && setKept(part));
    return () => {
      active = false;
    };
  }, [userId, guide]);
  const ready = kept !== undefined;
  const parts = guidePath(paths, kept ?? null);
  const index = Math.max(0, parts.indexOf(kept as Part));
  const fraction = ready ? (index + 1) / parts.length : null;
  useEffect(() => reportFraction(fraction), [fraction, reportFraction]);

  function keep(part: Part | null) {
    setKept(part);
    if (userId !== undefined) void saveGuidePart(userId, guide, part);
  }
  function turnTo(part: Part | null, forward: boolean) {
    void haptic("light");
    page?.turn(forward);
    keep(part);
  }
  return {
    part: ready ? (parts[index] as Part) : null,
    index,
    last: parts.length - 1,
    go: (part: Part) => turnTo(part, true),
    next: () => turnTo(parts[index + 1] ?? null, true),
    /** Undefined on the first page, whose Back is the journey's own. */
    back: index > 0 ? () => turnTo(index === 1 ? null : parts[index - 1], false) : undefined,
    forget: () => {
      if (userId !== undefined) void saveGuidePart(userId, guide, null);
    },
  };
}

/** One page of a guide, whose closing page asks nothing. */
export function GuidePage({
  guide,
  title,
  lead,
  error,
  primary,
  later,
  children,
}: {
  guide: { index: number; last: number; back: (() => void) | undefined };
  title: MessageKey;
  lead?: MessageKey;
  error: Error | null;
  primary: DockAction;
  later?: Pick<DockAction, "onPress" | "disabled">;
  children: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <StepPage
      title={t(title)}
      question={
        guide.index < guide.last && guide.last > 2
          ? { n: guide.index, total: guide.last - 1 }
          : undefined
      }
      actions={
        <Dock primary={primary} later={later} onBack={guide.back}>
          <Failure error={error} />
        </Dock>
      }
    >
      {lead ? <Lead text={lead} /> : null}
      {children}
    </StepPage>
  );
}

/** What a step shows until its data is here. It can still be put off when it cannot be read. */
export function StepLoading({
  error,
  onRetry,
  later,
}: {
  error: Error | null;
  onRetry: () => void;
  later?: Pick<DockAction, "onPress" | "disabled">;
}) {
  return (
    <StepPage actions={<Dock later={later} />}>
      <RequestFeedback loading={!error} error={error} onRetry={onRetry} />
    </StepPage>
  );
}

export function Failure({ error }: { error: Error | null }) {
  const { t } = useLocale();
  return error ? <RequestFeedback error={error} message={t("changesNotSaved")} /> : null;
}
