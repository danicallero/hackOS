import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState, View } from "react-native";
import { MyProjects } from "@/components/my-projects-screen";
import { MyQueuePage } from "@/components/my-queue-screen";
import { useMeContext } from "@/lib/me-context";
import { opensWithQueue } from "@/lib/project-tab";
import { useEventDates } from "@/lib/use-event-dates";
import { useMyQueue } from "@/lib/use-my-queue";
import { colors } from "@/theme";

type Home = "queue" | "projects";

/**
 * H19, H38: My projects, or My queue during the judging. It is chosen each time the tab or the app
 * opens and never changes under the reader.
 */
export function ProjectTab() {
  const { me } = useMeContext();
  const queue = useMyQueue();
  const current = me?.edition?.isCurrent !== false;
  const dates = useEventDates({ enabled: current, cacheFirst: true });
  const [home, setHome] = useState<Home | null>(null);
  const [opening, setOpening] = useState({ id: 1, answered: false });
  const [chosen, setChosen] = useState(0);
  const [creating, setCreating] = useState(false);
  const loadQueue = queue.load;
  const loadDates = dates.load;

  useFocusEffect(
    useCallback(() => {
      const open = () => {
        setOpening(({ id }) => ({ id: id + 1, answered: false }));
        void Promise.all([loadQueue(), loadDates()]).then(() =>
          setOpening(({ id }) => ({ id, answered: true })),
        );
      };
      open();
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") open();
      });
      return () => subscription.remove();
    }, [loadQueue, loadDates]),
  );

  if (chosen !== opening.id && !queue.loading && !dates.loading) {
    const judging =
      current && opensWithQueue(queue.data ?? [], dates.data?.judgingEndsAt ?? null, Date.now());
    const next = judging ? "queue" : "projects";
    // A project being created would close with its page.
    if (!creating && next !== home) setHome(next);
    // What the device remembers opens the page at once; the server's answer settles it.
    if (opening.answered) setChosen(opening.id);
  }

  if (home === "queue") return <MyQueuePage queue={queue} />;
  // Either page may follow, and the title of the wrong one would flash.
  if (home === null && me?.hasQueueItems)
    return <View style={{ backgroundColor: colors.background, flex: 1 }} />;
  return <MyProjects queue={queue} onCreating={setCreating} />;
}
