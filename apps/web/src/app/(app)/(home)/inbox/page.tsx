"use client";

import { useSearchParams } from "next/navigation";
import { MessagesTab } from "./inbox-tabs";

/** H50: the inbox's two saved subsets are views; its settings sit behind the gear (H51). */
export default function InboxPage() {
  const unreadOnly = useSearchParams().get("view") === "unread";
  return <MessagesTab unreadOnly={unreadOnly} />;
}
