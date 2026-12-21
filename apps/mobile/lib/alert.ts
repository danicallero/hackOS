import { ActionSheetIOS, Alert, type AlertButton, type AlertOptions, Platform } from "react-native";

/**
 * Android draws the dialog itself (`AlertHost`): the system Alert there is Material and the app's
 * look is Apple's (docs/design-mobile.md).
 */
export interface AlertRequest {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
  input?: { placeholder?: string };
}

let nextId = 1;
let queue: AlertRequest[] = [];
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function alert(...args: Parameters<typeof Alert.alert>): void {
  if (Platform.OS !== "android") {
    Alert.alert(...args);
    return;
  }
  const [title, message, buttons, options] = args;
  queue = [
    ...queue,
    { id: nextId++, title, message, buttons: buttons ?? [{ text: "OK" }], options },
  ];
  emit();
}

export function promptAlert(
  title: string,
  buttons: { text: string; style?: "cancel"; onPress?: (value: string) => void }[],
  placeholder?: string,
): void {
  if (Platform.OS === "ios") {
    Alert.prompt(
      title,
      undefined,
      buttons.map((button) => ({
        text: button.text,
        style: button.style,
        isPreferred: button.style !== "cancel",
        onPress: (value?: string) => button.onPress?.(value ?? ""),
      })),
      "plain-text",
    );
    return;
  }
  queue = [
    ...queue,
    {
      id: nextId++,
      title,
      buttons: buttons.map((button) => ({
        text: button.text,
        style: button.style,
        onPress: (value?: unknown) => button.onPress?.(typeof value === "string" ? value : ""),
      })) as AlertButton[],
      input: { placeholder },
    },
  ];
  emit();
}

export function currentAlert(): AlertRequest | undefined {
  return queue[0];
}

export function dismissAlert(id: number): void {
  queue = queue.filter((request) => request.id !== id);
  emit();
}

export function subscribeAlerts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** HIG Action sheets. */
export function confirmDestructive({
  title,
  confirm,
  cancel,
  onConfirm,
}: {
  title: string;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
}): void {
  if (Platform.OS === "ios") {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options: [confirm, cancel], destructiveButtonIndex: 0, cancelButtonIndex: 1 },
      (index) => {
        if (index === 0) onConfirm();
      },
    );
    return;
  }
  alert(title, undefined, [
    { text: cancel, style: "cancel" },
    { text: confirm, style: "destructive", onPress: onConfirm },
  ]);
}
