import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import {
  type ComponentType,
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useWindowDimensions, View } from "react-native";
import type { SheetRoute } from "@/components/navigation";
import { confirmDiscard } from "@/lib/discard-guard";
import { useLocale } from "@/lib/i18n";
import {
  SideInsetsAppliedContext,
  SurfaceInsetsContext,
  useSideInsets,
} from "@/lib/vertical-bar-edge";
import { bookPageInsets, useBookCrease } from "@/theme/fold-region";

type FormSheet = { content: ReactNode; onClose: () => void; dirty?: boolean };
type HorizontalInsets = { left: number; right: number };
const NO_FRAME_INSETS: HorizontalInsets = { left: 0, right: 0 };
const sheets = new Map<string, FormSheet>();
const listeners = new Map<string, Set<() => void>>();
/** Animates the card away before the pop. */
export const SheetDismissContext = createContext<(() => void) | undefined>(undefined);

/** Undefined outside a sheet route. */
export const useSheetDismiss = () => useContext(SheetDismissContext);

function subscribe(id: string, listener: () => void) {
  const subscribers = listeners.get(id) ?? new Set<() => void>();
  subscribers.add(listener);
  listeners.set(id, subscribers);
  return () => {
    subscribers.delete(listener);
    if (subscribers.size === 0) listeners.delete(id);
  };
}

function publish(id: string) {
  for (const listener of listeners.get(id) ?? []) listener();
}

function setSheet(id: string, sheet: FormSheet) {
  const previous = sheets.get(id);
  if (
    previous &&
    previous.content === sheet.content &&
    previous.onClose === sheet.onClose &&
    previous.dirty === sheet.dirty
  )
    return;
  sheets.set(id, sheet);
  publish(id);
}

function deleteSheet(id: string) {
  if (!sheets.delete(id)) return;
  publish(id);
}

/** H50: keep the editor and its save callbacks with the screen that opened it. */
export function NativeFormSheet({
  content,
  onClose,
  route = "/form-sheet",
  fullHeight = false,
  dirty = false,
}: FormSheet & { route?: SheetRoute; fullHeight?: boolean }) {
  const id = useId();
  const router = useRouter();

  useLayoutEffect(() => {
    setSheet(id, { content, onClose, dirty });
  }, [id, content, onClose, dirty]);

  useEffect(() => {
    router.push({ pathname: route, params: fullHeight ? { id, fullHeight: "true" } : { id } });
    return () => {
      deleteSheet(id);
    };
  }, [fullHeight, id, route, router]);

  return null;
}

type Frame = ComponentType<{
  children: ReactNode;
  closing: boolean;
  frameInsets: HorizontalInsets;
  onClosed: () => void;
  onDismiss: () => void;
}>;

/** `frame` animates the route itself, so closing waits for it before popping. */
export function NativeFormSheetScreen({ frame: Frame }: { frame?: Frame }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const subscribeToSheet = useCallback((listener: () => void) => subscribe(id, listener), [id]);
  const readSheet = useCallback(() => sheets.get(id), [id]);
  const sheet = useSyncExternalStore(subscribeToSheet, readSheet);
  const lastSheet = useRef(sheet);
  if (sheet) lastSheet.current = sheet;

  const removing = useRef(false);

  useEffect(
    () =>
      navigation.addListener("beforeRemove", () => {
        // A removal held back for confirmation must not tell the opener that the sheet closed.
        if (sheets.get(id)?.dirty) return;
        removing.current = true;
        sheets.get(id)?.onClose();
      }),
    [id, navigation],
  );

  // A link that arrives replaces the stack without `beforeRemove`, even over a sheet with input.
  useEffect(
    () => () => {
      if (!removing.current) sheets.get(id)?.onClose();
    },
    [id],
  );

  const pop = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/schedule");
  }, [router]);
  const [closing, setClosing] = useState(false);
  const dirty = sheet?.dirty ?? false;
  const { t } = useLocale();
  // Discarding is the opener's to do: it drops the sheet, which then leaves as any closed one.
  const discard = useCallback(() => confirmDiscard(t, () => sheets.get(id)?.onClose()), [id, t]);
  usePreventRemove(dirty, discard);
  const dismiss = useCallback(() => {
    if (dirty) discard();
    else if (Frame) setClosing(true);
    else pop();
  }, [dirty, discard, Frame, pop]);

  useFocusEffect(
    useCallback(() => {
      if (!sheet && !removing.current) dismiss();
    }, [dismiss, sheet]),
  );

  // H4: a sheet keeps its content, absolute controls included, clear of the system's side column.
  const side = useSideInsets();
  // H4: a whole-window card keeps its header and form on one page of a book pose, never across the hinge.
  const crease = useBookCrease();
  const { width } = useWindowDimensions();
  const { left, right } = side;
  const pageInsets = useMemo(
    () => bookPageInsets(width, crease, { left, right }),
    [width, crease, left, right],
  );
  const frameInsets = crease ? pageInsets : NO_FRAME_INSETS;
  const contentInsets = crease ? NO_FRAME_INSETS : pageInsets;
  const body = (
    <SheetDismissContext.Provider value={dismiss}>
      {lastSheet.current?.content ?? null}
    </SheetDismissContext.Provider>
  );
  const content = Frame ? (
    <SurfaceInsetsContext.Provider value={contentInsets}>{body}</SurfaceInsetsContext.Provider>
  ) : (
    <View style={{ flex: 1, marginLeft: side.left, marginRight: side.right }}>
      <SideInsetsAppliedContext.Provider value>{body}</SideInsetsAppliedContext.Provider>
    </View>
  );
  if (!Frame) return content;
  return (
    <Frame closing={closing} frameInsets={frameInsets} onClosed={pop} onDismiss={dismiss}>
      {content}
    </Frame>
  );
}
