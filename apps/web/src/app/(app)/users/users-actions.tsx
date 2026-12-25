"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { ShieldCheckIcon } from "@phosphor-icons/react/dist/csr/ShieldCheck";
import Link from "next/link";
import { useState } from "react";
import { MoreMenu } from "@/components/common/more-menu";
import { UserRosterExportPanel } from "@/components/exports/user-roster-export-panel";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import type { UserListItem } from "@/lib/types";

// H8/H10
export function UsersActions({ users }: { users: UserListItem[] }) {
  const { t } = useLocale();
  const canExport = useCan(CAPABILITIES.EXPORTS_RUN);
  const canInvite = useCan(CAPABILITIES.INVITES_MANAGE);
  const canReview = useCan(CAPABILITIES.ADMIN_ALL);
  const [exportOpen, setExportOpen] = useState(false);
  if (!canExport && !canInvite && !canReview) return null;
  return (
    <>
      <MoreMenu>
        {canInvite && (
          <DropdownMenuItem asChild>
            <Link href="/users?view=invites">
              <EnvelopeSimpleIcon aria-hidden="true" />
              {t("invitationManagement")}
            </Link>
          </DropdownMenuItem>
        )}
        {canExport && (
          <DropdownMenuItem onSelect={() => setExportOpen(true)}>
            <DownloadSimpleIcon aria-hidden="true" />
            {t("export")}
          </DropdownMenuItem>
        )}
        {canReview && (
          <>
            {(canInvite || canExport) && <DropdownMenuSeparator />}
            <DropdownMenuItem asChild>
              <Link href="/users/review-accounts">
                <ShieldCheckIcon aria-hidden="true" />
                {t("reviewFixturesButton")}
              </Link>
            </DropdownMenuItem>
          </>
        )}
      </MoreMenu>
      {canExport && (
        <UserRosterExportPanel users={users} open={exportOpen} onOpenChange={setExportOpen} />
      )}
    </>
  );
}
