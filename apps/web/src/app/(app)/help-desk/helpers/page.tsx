"use client";

import { HelpDeskSectionHeader } from "@/app/(app)/help-desk/section-header";
import { HelpersDirectory } from "./helpers-directory";

export default function HelpersPage() {
  return <HelpersDirectory header={<HelpDeskSectionHeader />} />;
}
