import { ActionSheetIOS, Alert, type AlertButton, type AlertOptions, Platform } from "react-native";
import { anchorTag, type PopoverAnchor } from "@/lib/popover-anchor";

/**
 * Android draws the dialog itself (`AlertHost`): the system Alert there is Material and the app's
 * look is Apple's (docs/design/mobile.md).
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

/** UIKit's field takes no placeholder, so iOS shows it as the message. */
export function promptAlert(
  title: string,
  buttons: { text: string; style?: "cancel"; onPress?: (value: string) => void }[],
  placeholder?: string,
): void {
  if (Platform.OS === "ios") {
    Alert.prompt(
      title,
      placeholder,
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

interface SheetAction {
  text: string;
  destructive?: boolean;
  onPress: () => void;
}

/** HIG Action sheets. Android stacks every action and Cancel in the app's own dialog. */
export function chooseAction(
  title: string,
  actions: SheetAction[],
  cancel: string,
  anchor: PopoverAnchor,
): void {
  if (Platform.OS === "ios") {
    const destructive = actions.findIndex((action) => action.destructive);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...actions.map((action) => action.text), cancel],
        cancelButtonIndex: actions.length,
        destructiveButtonIndex: destructive < 0 ? undefined : destructive,
        anchor: anchorTag(anchor),
      },
      (index) => actions[index]?.onPress(),
    );
    return;
  }
  alert(
    title,
    undefined,
    [
      ...actions.map(({ text, destructive, onPress }) => ({
        text,
        style: destructive ? ("destructive" as const) : undefined,
        onPress,
      })),
      { text: cancel, style: "cancel" },
    ],
    { cancelable: true },
  );
}

export function confirmDestructive({
  title,
  confirm,
  cancel,
  onConfirm,
  anchor,
}: {
  title: string;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
  anchor: PopoverAnchor;
}): void {
  chooseAction(title, [{ text: confirm, destructive: true, onPress: onConfirm }], cancel, anchor);
}
