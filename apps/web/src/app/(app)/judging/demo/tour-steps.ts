/** The guided tour's steps (H29-H39). Pure: the simulation's state decides where it stands. */

import type { MessageKey } from "@/lib/i18n";
import { JUDGING_ANCHORS, type JudgingAnchor } from "../judging-anchors";
import type { JudgingDemoSnapshot } from "./engine";

type TourStepId =
  | "welcome"
  | "waiting"
  | "notify"
  | "queue"
  | "bringIn"
  | "project"
  | "start"
  | "timer"
  | "sendBack"
  | "viewProject"
  | "criteria"
  | "submit"
  | "next";

export interface TourStep {
  id: TourStepId;
  title: MessageKey;
  body: MessageKey;
  /** First one on screen is pointed at. */
  anchors: JudgingAnchor[];
  /** Which team the anchors belong to, when they repeat per team. */
  team?: "called" | "active";
  side: "right" | "bottom" | "top" | "left";
  /** The person does it on the real control: there is no Next. */
  action?: true;
  /** State of the room the step is about. */
  needs?: "in-room" | "presenting";
}

const A = JUDGING_ANCHORS;

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "welcome",
    title: "judgingTourWelcomeTitle",
    body: "judgingTourWelcomeBody",
    anchors: [A.demoBanner],
    side: "bottom",
  },
  {
    id: "waiting",
    title: "judgingTourWaitingTitle",
    body: "judgingTourWaitingBody",
    anchors: [A.waitingRoom],
    side: "right",
  },
  {
    id: "notify",
    title: "judgingTourNotifyTitle",
    body: "judgingTourNotifyBody",
    anchors: [A.notify, A.waitingRoom],
    team: "called",
    side: "bottom",
  },
  {
    id: "queue",
    title: "judgingTourQueueTitle",
    body: "judgingTourQueueBody",
    anchors: [A.queue],
    side: "right",
  },
  {
    id: "bringIn",
    title: "judgingTourBringInTitle",
    body: "judgingTourBringInBody",
    anchors: [A.bringIn, A.waitingRoom],
    team: "called",
    side: "right",
    action: true,
  },
  {
    id: "project",
    title: "judgingTourProjectTitle",
    body: "judgingTourProjectBody",
    anchors: [A.project],
    side: "left",
    needs: "in-room",
  },
  {
    id: "start",
    title: "judgingTourStartTitle",
    body: "judgingTourStartBody",
    anchors: [A.start, A.project],
    team: "active",
    side: "bottom",
    action: true,
    needs: "in-room",
  },
  {
    id: "timer",
    title: "judgingTourTimerTitle",
    body: "judgingTourTimerBody",
    anchors: [A.timerToggle, A.project],
    team: "active",
    side: "bottom",
    needs: "presenting",
  },
  {
    id: "sendBack",
    title: "judgingTourSendBackTitle",
    body: "judgingTourSendBackBody",
    anchors: [A.sendBack],
    team: "active",
    side: "bottom",
    needs: "presenting",
  },
  {
    id: "viewProject",
    title: "judgingTourViewProjectTitle",
    body: "judgingTourViewProjectBody",
    anchors: [A.viewProject],
    side: "bottom",
    needs: "presenting",
  },
  {
    id: "criteria",
    title: "judgingTourCriteriaTitle",
    body: "judgingTourCriteriaBody",
    anchors: [A.criteria, A.review],
    side: "left",
    needs: "presenting",
  },
  {
    id: "submit",
    title: "judgingTourSubmitTitle",
    body: "judgingTourSubmitBody",
    anchors: [A.submitReview, A.review],
    team: "active",
    side: "top",
    action: true,
    needs: "presenting",
  },
  {
    id: "next",
    title: "judgingTourNextTitle",
    body: "judgingTourNextBody",
    anchors: [A.entryMenu, A.waitingRoom],
    team: "called",
    side: "right",
  },
];

const indexOf = (id: TourStepId) => TOUR_STEPS.findIndex((step) => step.id === id);

/**
 * Where the tour stands given what happened in the room. A step the person
 * already did is skipped, and undoing one goes back to it, so the tour never
 * asks for a control that is not there.
 */
export function resolveTourStep(index: number, snapshot: JudgingDemoSnapshot): number {
  const step = TOUR_STEPS[index];
  if (!step) return index;
  if (step.id === "bringIn" && snapshot.activeId !== null) return indexOf("project");
  if ((step.id === "bringIn" || step.needs) && snapshot.activeId === null)
    return snapshot.finishedOne ? indexOf("next") : indexOf("bringIn");
  if (step.id === "start" && snapshot.activeStatus === "presenting") return indexOf("timer");
  if (step.needs === "presenting" && snapshot.activeStatus === "in_room") return indexOf("start");
  return index;
}
