"use client";

import { SkeletonPage } from "@/components/common/skeletons";

/**
 * Route-level fallback while a workspace's code loads: the page-title row, a
 * toolbar and list rows, so the real page lands without moving the header or
 * reflowing the canvas. Pages that know their data shape draw their own.
 */
export default function AppLoading() {
  return <SkeletonPage />;
}
