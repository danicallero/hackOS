"use client";

// H29, H36

import { useCallback, useEffect, useRef, useState } from "react";
import { useSidebar } from "@/components/ui/sidebar";
import { openCompanionWindow } from "@/lib/companion-window";
import type { Translate } from "@/lib/i18n";
import { toast } from "@/lib/toast";

const FOCUS_MODE_KEY = "hackos.judging.focus-layout";
const REVIEW_RETURN_GRACE_MS = 1500;

// Per viewer.
export function useFocusPreference(stored = true) {
  const [focusMode, setFocusMode] = useState(false);
  useEffect(() => {
    if (!stored) return;
    try {
      if (window.localStorage.getItem(FOCUS_MODE_KEY) === "on") setFocusMode(true);
    } catch {
      // localStorage throws when the browser blocks storage.
    }
  }, [stored]);
  const changeFocusMode = (next: boolean) => {
    setFocusMode(next);
    if (!stored) return;
    try {
      window.localStorage.setItem(FOCUS_MODE_KEY, next ? "on" : "off");
    } catch {
      // localStorage throws when the browser blocks storage.
    }
  };
  return { focusMode, changeFocusMode };
}

export function useFocusSidebar(focusing: boolean) {
  const { open: sidebarOpen, setOpen: setSidebarOpen } = useSidebar();
  const collapsedForFocusRef = useRef(false);
  useEffect(() => {
    if (focusing && sidebarOpen) {
      collapsedForFocusRef.current = true;
      setSidebarOpen(false);
    } else if (!focusing && collapsedForFocusRef.current) {
      collapsedForFocusRef.current = false;
      setSidebarOpen(true);
    }
  }, [focusing, sidebarOpen, setSidebarOpen]);
}

// The window opens after the project tab so it is frontmost.
export function useReviewWindow(
  reviewable: boolean,
  reviewTargetId: number | null,
  activeRoomId: number | null,
  t: Translate,
  windowOnLinks: boolean,
) {
  const reviewWindowRef = useRef<Window | null>(null);
  const openedAtRef = useRef(0);
  const [windowOpen, setWindowOpen] = useState(false);

  const closeReviewWindow = useCallback(() => {
    const existing = reviewWindowRef.current;
    reviewWindowRef.current = null;
    setWindowOpen(false);
    if (existing && !existing.closed) existing.close();
  }, []);

  const moveReviewToWindow = useCallback(async () => {
    if (
      !windowOnLinks ||
      !reviewable ||
      reviewTargetId == null ||
      !window.matchMedia("(min-width: 1024px)").matches
    )
      return;
    if (reviewWindowRef.current && !reviewWindowRef.current.closed) return;
    const url = new URL(
      `/judging-popup/${reviewTargetId}?roomId=${activeRoomId}`,
      window.location.origin,
    ).toString();
    // Outlives a trip to another tab.
    const opened = await openCompanionWindow({
      url,
      title: t("scoring"),
      name: "hackos-judging-review-window",
      width: 440,
      height: 680,
    });
    if (!opened) {
      toast.error(t("reviewWindowBlocked"), { compactTitle: t("toastOpenReview") });
      return;
    }
    reviewWindowRef.current = opened;
    openedAtRef.current = Date.now();
    setWindowOpen(true);
    opened.addEventListener("pagehide", closeReviewWindow);
  }, [windowOnLinks, reviewable, reviewTargetId, activeRoomId, closeReviewWindow, t]);

  useEffect(() => {
    const onReturn = () => {
      // Opening windows shuffles focus: only a later return closes the evaluation.
      if (Date.now() - openedAtRef.current < REVIEW_RETURN_GRACE_MS) return;
      if (document.visibilityState === "visible") closeReviewWindow();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [closeReviewWindow]);

  return { windowOpen, moveReviewToWindow };
}
