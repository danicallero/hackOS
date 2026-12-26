"use client";

import { FilePdfIcon } from "@phosphor-icons/react/dist/csr/FilePdf";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { KeyFacts } from "@/components/common/record-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { CvViewer } from "@/components/profile/cv-viewer";
import { SocialLinks } from "@/components/profile/social-links";
import { Button } from "@/components/ui/button";
import type { DirectoryEntry } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * H63: a person as whoever scans them reads it. Their page opens with it, and the onboarding fills
 * it in while they answer (H55).
 */
export function PersonCard({
  entry,
  role,
  present,
  avatar,
  as: Name = "p",
}: {
  entry: DirectoryEntry;
  role?: string | null;
  present?: boolean;
  /** Takes the photo's place where its owner can change it. */
  avatar?: React.ReactNode;
  as?: "h1" | "p";
}) {
  const { t } = useLocale();
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      {avatar ?? (
        <UserAvatar
          userId={entry.userId}
          name={entry.displayName}
          image={entry.photoUrl}
          className="size-24 sm:size-28"
          decorative
        />
      )}
      <div className="flex max-w-full flex-col items-center gap-1">
        <Name
          className={cn(
            "max-w-full wrap-anywhere",
            Name === "h1" ? "type-page-title" : "type-section-title",
          )}
        >
          {entry.displayName}
        </Name>
        {present && <StatusBadge tone="success">{t("helpDeskPresent")}</StatusBadge>}
        {entry.headline && (
          <p className="max-w-prose text-pretty wrap-anywhere">{entry.headline}</p>
        )}
        {(role || entry.locationNote) && (
          <KeyFacts className="justify-center">
            {role && <span key="role">{role}</span>}
            {entry.locationNote && (
              <span key="location" className="inline-flex items-center gap-1">
                <MapPinIcon aria-hidden="true" />
                {entry.locationNote}
              </span>
            )}
          </KeyFacts>
        )}
      </div>
      {entry.bio && (
        <p className="max-w-prose whitespace-pre-line text-muted-foreground text-sm wrap-anywhere text-pretty">
          {entry.bio}
        </p>
      )}
      <SocialLinks
        links={entry.socials}
        className="flex max-w-full flex-wrap justify-center gap-x-4 space-y-0"
      />
      {entry.cvUrl && (
        <CvViewer
          path={entry.cvUrl}
          name={entry.displayName}
          trigger={
            <Button type="button" variant="outline">
              <FilePdfIcon aria-hidden="true" />
              {t("viewCv")}
            </Button>
          }
        />
      )}
    </div>
  );
}
