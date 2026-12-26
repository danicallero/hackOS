"use client";

import { resolveRoom } from "@hackos/shared/localized-text";
import { PageSection } from "@/components/common/page-section";
import { NumberProperty, PropertyList } from "@/components/common/property-list";
import { QUEUE_PROPERTIES } from "@/components/queue/queue-times";
import { useLocale } from "@/lib/i18n";
import type { QueueGroup } from "@/lib/queue";

/** H29, H46: a room left empty follows the queue. */
export function WaitingCapacity({
  queue,
  onSave,
  onSaveRoom,
}: {
  queue: QueueGroup;
  onSave: (capacity: number) => Promise<unknown>;
  onSaveRoom: (roomId: number, capacity: number | null) => Promise<unknown>;
}) {
  const { t, language } = useLocale();
  const title = t("waitingRoomCapacity");
  // A single room has no other to differ from: the API keeps one value for both.
  const rooms = queue.rooms.length > 1 ? queue.rooms : [];
  return (
    <PageSection prominent title={title}>
      <PropertyList title={title} fold={false} className={QUEUE_PROPERTIES}>
        <NumberProperty
          label={t("waitingCapacityDefault")}
          hint={t("hintWaitingCapacity")}
          value={queue.maxInWaitingArea}
          min={0}
          required
          onSave={onSave}
        />
        {rooms.map((room) => (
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
