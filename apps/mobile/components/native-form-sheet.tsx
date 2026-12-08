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
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

type FormSheet = { content: ReactNode; onClose: () => void };
/** `glass-sheet` is the frosted, resizable one, for reading over the page that opened it. */
/** `form-screen` is a whole-screen card that rises from the bottom, for creators and editors. */
type SheetRoute = "/form-sheet" | "/glass-sheet" | "/form-screen";
const sheets = new Map<string, FormSheet>();
const listeners = new Set<() => void>();
const DismissContext = createContext<(() => void) | undefined>(undefined);

/** Closes the route the caller is drawn in; undefined outside a sheet route. */
export const useSheetDismiss = () => useContext(DismissContext);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function publish() {
  for (const listener of listeners) listener();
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
    sheets.set(id, { content, onClose });
    publish();
  }, [id, content, onClose]);

  useEffect(() => {
    router.push({ pathname: route, params: { id } });
    return () => {
      sheets.delete(id);
      publish();
    };
  }, [id, route, router]);

  return null;
}

type Frame = ComponentType<{
  children: ReactNode;
  closing: boolean;
  onClosed: () => void;
  onDismiss: () => void;
}>;

/** `frame` animates the route itself, so closing waits for it before popping. */
export function NativeFormSheetScreen({ frame: Frame }: { frame?: Frame }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const sheet = useSyncExternalStore(subscribe, () => sheets.get(id));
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

  const content = (
    <DismissContext.Provider value={dismiss}>
      {lastSheet.current?.content ?? null}
    </DismissContext.Provider>
  );
  if (!Frame) return content;
  return (
    <Frame closing={closing} onClosed={pop} onDismiss={dismiss}>
      {content}
    </Frame>
  );
}
