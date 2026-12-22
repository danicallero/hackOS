import { useCallback, useEffect, useState } from "react";

// TypeScript's DOM lib has no Document Picture-in-Picture types yet.
declare global {
  interface Window {
    documentPictureInPicture?: {
      requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
    };
  }
}

interface CompanionWindowOptions {
  url: string;
  title: string;
  /** Repeated opens reuse one popup. */
  name: string;
  width: number;
  height: number;
  onClosed?: () => void;
}

/**
 * Document Picture-in-Picture is the only way to stay above other windows and needs
 * a user gesture; other browsers get a popup. Null when the popup is blocked.
 */
export async function openCompanionWindow({
  url,
  title,
  name,
  width,
  height,
  onClosed,
}: CompanionWindowOptions): Promise<Window | null> {
  if (window.documentPictureInPicture) {
    try {
      const pipWindow = await window.documentPictureInPicture.requestWindow({ width, height });
      const iframe = pipWindow.document.createElement("iframe");
      iframe.src = url;
      iframe.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;";
      pipWindow.document.body.style.margin = "0";
      pipWindow.document.title = title;
      pipWindow.document.body.append(iframe);
      if (onClosed) pipWindow.addEventListener("pagehide", onClosed);
      return pipWindow;
    } catch {
      // Denied (no user gesture, or one already open): use the popup.
    }
  }
  const popup = window.open(
    url,
    name,
    `popup=yes,width=${width},height=${height},resizable=yes,scrollbars=yes`,
  );
  // Focus once: refocusing would steal focus from whatever the reviewer clicks next.
  if (popup) {
    popup.focus();
    if (onClosed) popup.addEventListener("unload", onClosed);
  }
  return popup;
}

const WINDOW_PREFERENCE_KEY = "hackos.review-window.on-links";

/** Popups are blocked or behave as tabs on WebKit. */
function isWebKitBrowser(): boolean {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true;
  return /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|Firefox|Android/.test(ua);
}

/** Per device. An explicit "open in a window" button is unaffected. */
export function useCompanionWindowPreference() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(WINDOW_PREFERENCE_KEY);
    } catch {
      // Storage can be blocked; the default applies.
    }
    setEnabled(stored ? stored === "on" : !isWebKitBrowser());
  }, []);
  const change = useCallback((next: boolean) => {
    setEnabled(next);
    try {
      window.localStorage.setItem(WINDOW_PREFERENCE_KEY, next ? "on" : "off");
    } catch {
      // Storage can be blocked; the choice then lasts for this page.
    }
  }, []);
  return { windowOnLinks: enabled, changeWindowOnLinks: change };
}
