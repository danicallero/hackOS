"use client";

import { createContext, useContext } from "react";
import { createPortal } from "react-dom";

/**
 * The action slot of a header shared by several views. Undefined: there is no
 * shared header. Null: it has not mounted yet.
 */
export const HeaderHostContext = createContext<HTMLElement | null | undefined>(undefined);

/**
 * A view's own actions, handlers attached, placed on the shared header's title
 * row; rendered where they are when the view stands alone (H55).
 */
export function HeaderActions({ children }: { children: React.ReactNode }) {
  const host = useContext(HeaderHostContext);
  if (host === undefined) return children;
  return host && createPortal(children, host);
}
