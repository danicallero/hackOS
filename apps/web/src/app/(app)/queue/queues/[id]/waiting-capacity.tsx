"use client";

import { resolveRoom } from "@hackos/shared/localized-text";
import { PageSection } from "@/components/common/page-section";
import { NumberProperty, PropertyList } from "@/components/common/property-list";
import { QUEUE_PROPERTIES } from "@/components/queue/queue-times";
import { useLocale } from "@/lib/i18n";
import type { QueueGroup } from "@/lib/queue";

type SaveCapacity = (capacity: number) => Promise<unknown>;

function QueueCapacity({
  label,
  queue,
  onSave,
}: {
  label: string;
  queue: QueueGroup;
  onSave: SaveCapacity;
}) {
  const { t } = useLocale();
  return (
    <NumberProperty
      label={label}
      hint={t("hintWaitingCapacity")}
      value={queue.maxInWaitingArea}
      min={0}
      required
      onSave={onSave}
    />
  );
}

/** A single room has no other to differ from: the API keeps one value for both. */
const roomsDiffer = (queue: QueueGroup) => queue.rooms.length > 1;

/** One property of the queue while its rooms cannot differ; `WaitingCapacity` lists them otherwise. */
export function SharedWaitingCapacity({
  queue,
  onSave,
}: {
  queue: QueueGroup;
  onSave: SaveCapacity;
}) {
  const { t } = useLocale();
  return roomsDiffer(queue) ? null : (
    <QueueCapacity label={t("waitingRoomCapacity")} queue={queue} onSave={onSave} />
  );
}

/** H29, H46: a room left empty follows the queue. */
export function WaitingCapacity({
  queue,
  onSave,
  onSaveRoom,
}: {
  queue: QueueGroup;
  onSave: SaveCapacity;
  onSaveRoom: (roomId: number, capacity: number | null) => Promise<unknown>;
}) {
  const { t, language } = useLocale();
  const title = t("waitingRoomCapacity");
  if (!roomsDiffer(queue)) return null;
  return (
    <PageSection prominent title={title}>
      <PropertyList title={title} fold={false} className={QUEUE_PROPERTIES}>
        <QueueCapacity label={t("waitingCapacityDefault")} queue={queue} onSave={onSave} />
        {queue.rooms.map((room) => (
          <NumberProperty
            key={room.id}
            label={resolveRoom(room, language).name}
            value={room.maxInWaitingArea}
            min={0}
            emptyLabel={t("waitingCapacityFromQueue", { capacity: String(queue.maxInWaitingArea) })}
            onSave={(capacity) => onSaveRoom(room.id, capacity)}
          />
        ))}
      </PropertyList>
    </PageSection>
  );
}
