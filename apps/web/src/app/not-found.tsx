"use client";

import { FullPageError } from "@/components/common/full-page-error";

export default function NotFound() {
  return <FullPageError kind="not-found" onAction={() => window.location.assign("/")} />;
}
