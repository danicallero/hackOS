import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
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
import { bookPageInsets, useBookCrease } from "@/lib/fold-region";
import type { SheetRoute } from "@/lib/navigation";
import {
  SideInsetsAppliedContext,
  SurfaceInsetsContext,
  useSideInsets,
} from "@/lib/vertical-bar-edge";

type FormSheet = { content: ReactNode; onClose: () => void };
type HorizontalInsets = { left: number; right: number };
const NO_FRAME_INSETS: HorizontalInsets = { left: 0, right: 0 };
/** `glass-sheet` is the frosted, resizable one, for reading over the page that opened it. */
/** `form-screen` is a whole-screen card that rises from the bottom, for creators and editors. */
const sheets = new Map<string, FormSheet>();
const listeners = new Map<string, Set<() => void>>();
/** What the X of a card drawn in a sheet route calls: it animates the card away before the pop. */
export const SheetDismissContext = createContext<(() => void) | undefined>(undefined);

/** Closes the route the caller is drawn in; undefined outside a sheet route. */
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
  if (previous && previous.content === sheet.content && previous.onClose === sheet.onClose) return;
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
}: FormSheet & { route?: SheetRoute }) {
  const id = useId();
  const router = useRouter();

  useLayoutEffect(() => {
    setSheet(id, { content, onClose });
  }, [id, content, onClose]);

  useEffect(() => {
    router.push({ pathname: route, params: { id } });
    return () => {
      deleteSheet(id);
    };
  }, [id, route, router]);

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
        removing.current = true;
        sheets.get(id)?.onClose();
      }),
    [id, navigation],
  );

  const pop = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/schedule");
  }, [router]);
  const [closing, setClosing] = useState(false);
  const dismiss = useCallback(() => (Frame ? setClosing(true) : pop()), [Frame, pop]);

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
