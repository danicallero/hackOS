import { useSyncExternalStore } from "react";
import type { HelpTopic } from "./help-desk";

/**
 * H61/H64: the knowledge-topic picker is its own sheet, so the form that opened
 * it and the sheet share one draft selection. The form seeds it on open; the
 * sheet edits it; the form reads it back. Only one form is mounted at a time.
 */
interface TopicSelection {
  selected: HelpTopic[];
  maximum: number;
  /** Whether this person may add a name to the catalog (an eligible helper). */
  allowAdd: boolean;
}

let state: TopicSelection = { selected: [], maximum: 5, allowAdd: false };
const listeners = new Set<() => void>();

function publish(next: TopicSelection): void {
  state = next;
  for (const listener of listeners) listener();
}

export function seedTopicSelection(selected: HelpTopic[], maximum: number, allowAdd = false): void {
  publish({ selected, maximum, allowAdd });
}

export function setTopicSelection(selected: HelpTopic[]): void {
  publish({ ...state, selected });
}

export function useTopicSelection(): TopicSelection {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => state,
  );
}
