"use client";

import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { PageSection } from "@/components/common/page-section";
import { Property, PropertyList } from "@/components/common/property-list";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useServerResource } from "@/hooks/use-server-resource";
import { eventMoment } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { getQueueSettings, type QueueDraw, redrawQueues } from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";

/** H29, H38: when the teams see their places. Null once they do. */
function useShownAt() {
  const { t, language } = useLocale();
  const { data } = useServerResource(["queue-settings"], getQueueSettings);
  if (!data) return null;
  const startsAt = data.schedule_start_at;
  if (!startsAt) return t("queuePlacesShownAtFirstCall");
  if (Date.parse(startsAt) <= Date.now()) return null;
  const { day, clock } = eventMoment(language);
  return t("queuePlacesShownAt", { day: day(startsAt), time: clock(startsAt) });
}

/** H29: how the last draw went, only while it can still be repeated. */
export function QueueDrawResult({
  draw,
  onChanged,
}: {
  draw: QueueDraw;
  onChanged: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const shownAt = useShownAt();
  const { asked, met } = draw.wishes;
  const teams = (count: number) =>
    count === 0 ? t("queueDrawNone") : t("queueDrawTeams", { count });

  async function drawAgain() {
    setDrawing(true);
    try {
      await redrawQueues(draw.id);
      toast.success(t("queueDrawDone"), { compactTitle: t("queueDrawAgain") });
    } catch (err) {
      showErrorToast(err, t("queueDrawFailed"), { compactTitle: t("queueDrawAgain") });
    } finally {
      // A refusal means that the draw on screen is out of date.
      await onChanged();
      setConfirming(false);
      setDrawing(false);
    }
  }

  return (
    <PageSection
      prominent
      title={t("queueDrawTitle")}
      action={
        <Button variant="outline" disabled={drawing} onClick={() => setConfirming(true)}>
          {t("queueDrawAgain")}
        </Button>
      }
    >
      {draw.outdated && (
        <Alert variant="warning" role="status" className="mb-4">
          {t("queueDrawOutdated")}
        </Alert>
      )}
      <PropertyList title={t("queueDrawTitle")}>
        <Property label={t("queueDrawWishes")} hint={t("queueDrawWishesHint")}>
          {asked === 0 ? t("queueDrawNoWishes") : t("queueDrawWishesValue", { met, asked })}
        </Property>
        <Property label={t("queueDrawTight")} hint={t("queueDrawTightHint")}>
          {teams(draw.tightTeams)}
        </Property>
        <Property label={t("queueDrawLongWait")} hint={t("queueDrawLongWaitHint")}>
          {teams(draw.longWaitTeams)}
        </Property>
        {shownAt && <Property label={t("queuePlacesShown")}>{shownAt}</Property>}
      </PropertyList>
      <AlertModal
        open={confirming}
        onOpenChange={(open) => {
          if (!open && !drawing) setConfirming(false);
        }}
        title={t("queueDrawAgainTitle")}
        description={t("queueDrawAgainDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("queueDrawAgain")}
        destructive
        pending={drawing}
        onConfirm={() => void drawAgain()}
      />
    </PageSection>
  );
}
