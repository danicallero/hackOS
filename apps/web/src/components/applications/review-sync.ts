"use client";

import { useEffect, useRef } from "react";
import type { SaveState } from "@/lib/save-state";

/**
 * Realtime bridge between the review modal and its popup/PiP window, scoped per application.
 * Without `BroadcastChannel` each side keeps its own state and autosave.
 */
export interface ReviewSyncMessage {
  /** Per-tab id so a tab ignores its own broadcasts (no feedback loop). */
  source: string;
  responseId: number;
  score: number | null;
  notes: string;
  saveState: SaveState;
  status: string;
}

function reviewSyncChannelName(applicationId: number): string {
  return `hackos-review-sync-${applicationId}`;
}

function openReviewSyncChannel(applicationId: number): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    return new BroadcastChannel(reviewSyncChannelName(applicationId));
  } catch {
    return null;
  }
}

/** A null state means the active response is still seeding; received state is never echoed back. */
export function useReviewSync(
  applicationId: number | null,
  state: Omit<ReviewSyncMessage, "source"> | null,
  onRemoteMessage: (message: ReviewSyncMessage) => void,
): void {
  const instanceId = useRef<string>(undefined);
  if (instanceId.current === undefined) {
    instanceId.current = crypto.randomUUID();
  }
  const channelRef = useRef<BroadcastChannel | null>(null);
  const remoteStateRef = useRef<string | null>(null);
  const onRemoteMessageRef = useRef(onRemoteMessage);
  onRemoteMessageRef.current = onRemoteMessage;

  useEffect(() => {
    if (!applicationId) return;
    remoteStateRef.current = null;
    const channel = openReviewSyncChannel(applicationId);
    channelRef.current = channel;
    if (!channel) return;
    function handleMessage(event: MessageEvent<ReviewSyncMessage>) {
      if (event.data?.source === instanceId.current) return;
      const { responseId, score, notes, saveState, status } = event.data;
      remoteStateRef.current = JSON.stringify([responseId, score, notes, saveState, status]);
      onRemoteMessageRef.current(event.data);
    }
    channel.addEventListener("message", handleMessage);
    return () => {
      channel.removeEventListener("message", handleMessage);
      channel.close();
      channelRef.current = null;
    };
  }, [applicationId]);

  const { responseId, score, notes, saveState, status } = state ?? {};
  useEffect(() => {
    if (!applicationId || responseId === undefined) return;
    // H13: applying another window’s state must not broadcast it back. Two
    // different drafts crossing during arrow navigation otherwise echo forever.
    const snapshot = JSON.stringify([responseId, score, notes, saveState, status]);
    if (snapshot === remoteStateRef.current) return;
    remoteStateRef.current = null;
    channelRef.current?.postMessage({
      responseId,
      score,
      notes,
      saveState,
      status,
      source: instanceId.current,
    });
  }, [applicationId, responseId, score, notes, saveState, status]);
}
