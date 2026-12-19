import { useLocalSearchParams } from "expo-router";
import { ReminderPickerScreen } from "@/components/reminders-view";

/** H59: add or remove reminders for every activity of one kind. */
export default function ReminderPickerRoute() {
  const { kind = "" } = useLocalSearchParams<{ kind: string }>();
  return <ReminderPickerScreen kind={kind} />;
}
