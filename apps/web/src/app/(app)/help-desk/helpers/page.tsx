"use client";

import { HelpDeskSectionHeader } from "@/components/common/section-navigation";
import { HelpersDirectory } from "./helpers-directory";

export default function HelpersPage() {
  return <HelpersDirectory header={<HelpDeskSectionHeader />} />;
}
