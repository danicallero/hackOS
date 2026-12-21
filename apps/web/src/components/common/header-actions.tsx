"use client";

import { createContext, useContext } from "react";
import { createPortal } from "react-dom";

/** Undefined: there is no shared header. Null: it has not mounted yet. */
export const HeaderHostContext = createContext<HTMLElement | null | undefined>(undefined);

/** H55 */
export function HeaderActions({ children }: { children: React.ReactNode }) {
  const host = useContext(HeaderHostContext);
  if (host === undefined) return children;
  return host && createPortal(children, host);
}
