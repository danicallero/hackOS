import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";

type FormSheet = { content: ReactNode; onClose: () => void };
const sheets = new Map<string, FormSheet>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function publish() {
  for (const listener of listeners) listener();
}

/** H50: keep the editor and its save callbacks with the screen that opened it. */
export function NativeFormSheet({ content, onClose }: FormSheet) {
  const id = useId();
  const router = useRouter();

  useLayoutEffect(() => {
    sheets.set(id, { content, onClose });
    publish();
  }, [id, content, onClose]);

  useEffect(() => {
    router.push({ pathname: "/form-sheet", params: { id } });
    return () => {
      sheets.delete(id);
      publish();
    };
  }, [id, router]);

  return null;
}

export function NativeFormSheetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const sheet = useSyncExternalStore(subscribe, () => sheets.get(id));
  const lastSheet = useRef(sheet);
  if (sheet) lastSheet.current = sheet;

  useEffect(
    () => navigation.addListener("beforeRemove", () => sheets.get(id)?.onClose()),
    [id, navigation],
  );

  useFocusEffect(
    useCallback(() => {
      if (sheet) return;
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)/schedule");
    }, [router, sheet]),
  );

  return lastSheet.current?.content ?? null;
}
