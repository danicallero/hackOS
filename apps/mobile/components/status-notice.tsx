import { useIsFocused } from "expo-router";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { StyleSheet, useColorScheme, View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { AppText as Text } from "@/components/app-text";
import { useInk } from "@/components/form-ink";
import { PressableFeedback } from "@/components/pressable-feedback";
import { SymbolView, type SymbolViewProps } from "@/components/symbol";
import { TitleLine } from "@/components/title-line";
import { formatLastUpdate } from "@/lib/format-date";
import { useLocale } from "@/lib/i18n";
import { radius, type } from "@/theme";
import { colors } from "@/theme/colors";

const FAILED_VISIBLE_MS = 3000;
// An instant failure must still look like an attempt.
const MIN_ATTEMPT_MS = 500;

type Tone = "offline" | "error";
type Attempt = "idle" | "loading" | "failed";
type Action = () => unknown;

// A retry outlives the notice that started it: when the screen clears its error to
// reload and the notice remounts on a repeated failure, it resumes the spinner or
// the cross instead of resetting (the reset is what flickered).
const attempts = new Map<string, Attempt>();
const attemptListeners = new Set<() => void>();
const emitAttempts = () => {
  for (const listener of attemptListeners) listener();
};
const subscribeAttempts = (listener: () => void) => {
  attemptListeners.add(listener);
  return () => {
    attemptListeners.delete(listener);
  };
};

export function resetStatusNoticeAttempts() {
  attempts.clear();
  emitAttempts();
}

async function runAttempt(key: string, action: Action) {
  if (attempts.has(key)) return;
  attempts.set(key, "loading");
  emitAttempts();
  const [ok] = await Promise.all([
    Promise.resolve()
      .then(action)
      .then(
        (result) => result !== false,
        () => false,
      ),
    new Promise((resolve) => setTimeout(resolve, MIN_ATTEMPT_MS)),
  ]);
  if (ok) {
    attempts.delete(key);
  } else {
    attempts.set(key, "failed");
    setTimeout(() => {
      attempts.delete(key);
      emitAttempts();
    }, FAILED_VISIBLE_MS);
  }
  emitAttempts();
}

function StatusNotice({
  tone,
  icon,
  text,
  actionLabel,
  onAction,
}: {
  tone: Tone;
  icon: SymbolViewProps["name"];
  text: string;
  actionLabel: string;
  onAction?: Action;
}) {
  // The theme tokens are module-level: subscribe so a live light/dark switch repaints the notice.
  useColorScheme();
  const key = `${tone}:${text}`;
  const state = useSyncExternalStore(
    subscribeAttempts,
    () => attempts.get(key) ?? "idle",
    () => "idle" as Attempt,
  );

  const error = tone === "error";
  const ink = useInk();
  const palette = ink.scheme ? ink : colors;
  const color = error ? palette.label : palette.secondaryLabel;
  const destructive = ink.scheme ? colors.onBackdropDestructive : colors.destructive;
  const textStyle = [type.footnote, { color }];
  return (
    <View
      accessibilityLiveRegion={error ? "assertive" : "polite"}
      accessibilityRole={error ? "alert" : undefined}
      style={{
        alignItems: "center",
        alignSelf: "stretch",
        backgroundColor: ink.scheme ? ink.card : colors.hover,
        borderCurve: "continuous",
        borderRadius: radius.sheet,
        flexDirection: "row",
        gap: 8,
        marginBottom: 4,
        minHeight: 36,
        paddingHorizontal: 14,
        paddingVertical: 8,
      }}
    >
      <SymbolView
        name={icon}
        size={14}
        tintColor={error ? destructive : color}
        accessible={false}
      />
      <TitleLine
        style={{ flex: 1 }}
        trailing={
          onAction ? (
            <PressableFeedback
              accessibilityRole="button"
              accessibilityLabel={actionLabel}
              accessibilityState={{ busy: state === "loading" }}
              disabled={state === "loading"}
              hitSlop={8}
              onPress={() => {
                if (state === "idle") void runAttempt(key, onAction);
              }}
              style={{ alignItems: "center", justifyContent: "center" }}
            >
              <Text style={[textStyle, { fontWeight: "600", opacity: state === "idle" ? 1 : 0 }]}>
                {actionLabel}
              </Text>
              {state === "loading" ? (
                <View pointerEvents="none" style={styles.overlay}>
                  <AppActivityIndicator color={color} size={14} />
                </View>
              ) : null}
              {state === "failed" ? (
                <View pointerEvents="none" style={styles.overlay}>
                  <SymbolView name="xmark.circle.fill" size={14} tintColor={destructive} />
                </View>
              ) : null}
            </PressableFeedback>
          ) : null
        }
      >
        <Text selectable style={textStyle}>
          {text}
        </Text>
      </TitleLine>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    alignItems: "center",
    bottom: 0,
    justifyContent: "center",
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
});

// One notice per visible screen, however many requests failed. Every mounted notice
// registers here; a single one renders, and when the device is offline it speaks for
// the failed loads too (no connection is their cause), its action retrying them all.
interface Slot {
  id: number;
  tone: Tone;
  icon: SymbolViewProps["name"];
  text: string;
  actionLabel: string;
  action: { current?: Action };
}
const slots: Slot[] = [];
const slotListeners = new Set<() => void>();
let slotVersion = 0;
let nextId = 0;
const emitSlots = () => {
  slotVersion += 1;
  for (const listener of slotListeners) listener();
};
const subscribeSlots = (listener: () => void) => {
  slotListeners.add(listener);
  return () => {
    slotListeners.delete(listener);
  };
};

function useScreenFocused(): boolean {
  try {
    // biome-ignore lint/correctness/useHookAtTopLevel: the hook throws outside a navigator; the throw is deterministic per mount.
    return useIsFocused();
  } catch {
    // Outside a navigator (tests, overlays): always visible.
    return true;
  }
}

function useNoticeSlot(slot: Omit<Slot, "id" | "action"> & { action?: Action }): {
  tone: Tone;
  icon: SymbolViewProps["name"];
  text: string;
  actionLabel: string;
  action?: Action;
} | null {
  const id = useRef(++nextId).current;
  const focused = useScreenFocused();
  const action = useRef<Action | undefined>(slot.action);
  action.current = slot.action;
  const { tone, icon, text, actionLabel } = slot;
  // Layout effect: registered and re-rendered before paint, so returning to a screen never
  // shows a frame without its notice (that frame was the jump).
  useLayoutEffect(() => {
    if (!focused) return;
    const entry: Slot = { id, tone, icon, text, actionLabel, action };
    slots.push(entry);
    emitSlots();
    return () => {
      slots.splice(slots.indexOf(entry), 1);
      emitSlots();
    };
  }, [focused, id, tone, icon, text, actionLabel]);
  useSyncExternalStore(
    subscribeSlots,
    () => slotVersion,
    () => 0,
  );
  const owner = slots.find((entry) => entry.tone === "offline") ?? slots[0];
  if (!owner) return null;
  // The representative's own element renders it; the rest stay silent.
  const representative = slots.find((entry) => entry.tone === owner.tone) ?? owner;
  if (representative.id !== id) return null;
  const actions = slots.map((entry) => entry.action);
  const anyAction = actions.some((ref) => ref.current);
  return {
    tone: representative.tone,
    icon: representative.icon,
    text: representative.text,
    actionLabel: representative.actionLabel,
    action: anyAction
      ? async () => {
          const results = await Promise.all(
            actions.map((ref) => Promise.resolve().then(() => ref.current?.())),
          );
          return results.every((result) => result !== false);
        }
      : undefined,
  };
}

/** Offline is not an error, so never red. */
export function OfflineNotice({
  updatedAt,
  onReconnect,
}: {
  updatedAt?: string | null;
  onReconnect?: Action;
}) {
  const { language, t } = useLocale();
  const view = useNoticeSlot({
    tone: "offline",
    icon: "wifi.slash",
    text: updatedAt
      ? t("offlineModeUpdated", { updatedAt: formatLastUpdate(updatedAt, language, t) })
      : t("offlineMode"),
    actionLabel: t("offlineReconnect"),
    action: onReconnect,
  });
  return view ? <StatusNotice {...view} onAction={view.action} /> : null;
}

export function InfoNotice({ icon, text }: { icon: SymbolViewProps["name"]; text: string }) {
  return <StatusNotice tone="offline" icon={icon} text={text} actionLabel="" />;
}

/** A failed action, outside the one-per-screen slot that load failures share. */
export function ActionErrorNotice({ message }: { message: string }) {
  return (
    <StatusNotice tone="error" icon="exclamationmark.circle.fill" text={message} actionLabel="" />
  );
}

export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: Action }) {
  const { t } = useLocale();
  const view = useNoticeSlot({
    tone: "error",
    icon: "exclamationmark.circle.fill",
    text: message,
    actionLabel: t("retry"),
    action: onRetry,
  });
  return view ? <StatusNotice {...view} onAction={view.action} /> : null;
}
