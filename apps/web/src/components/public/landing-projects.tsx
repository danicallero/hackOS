"use client";

import Link from "next/link";
import { RowList } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { apiAssetUrl } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";
import { projectSummary } from "@/lib/project-text";
import type { FeaturedProjects } from "@/lib/public-content";
import { metaLine } from "@/lib/utils";
import { LandingRow } from "./landing-section";

const coverOf = (project: NativeProject) =>
  project.files?.find((file) => file.mimeType.startsWith("image/"));

/** H18, H49, H60 */
export function LandingProjects({ items, total }: FeaturedProjects) {
  const { t } = useLocale();
  // One text edge for every row: either all of them keep the image column or none does.
  const illustrated = items.some(coverOf);
  return (
    <>
      <RowList>
        {items.map((project) => {
          const cover = coverOf(project);
          return (
            <LandingRow
              key={project.id}
              href={`/gallery/${project.id}`}
              leading={
                illustrated && (
                  <span className="bg-muted aspect-video w-24 shrink-0 overflow-hidden rounded-control sm:w-32">
                    {cover && (
                      // biome-ignore lint/performance/noImgElement: policy-checked assets must avoid optimizer caches.
                      <img
                        src={apiAssetUrl(cover.thumbnailUrl ?? cover.url)}
                        alt=""
                        className="size-full object-cover"
                      />
                    )}
                  </span>
                )
              }
              title={project.name}
              detail={
                project.winners?.length
                  ? metaLine(
                      project.winners.flatMap((winner) => [
                        winner.challengeTitle,
                        t("rankLabel", { rank: winner.rank }),
                      ]),
                    )
                  : projectSummary(project.description, project.name)
              }
            />
          );
        })}
      </RowList>
      {total > items.length && (
        <Button variant="link" asChild>
          <Link href="/gallery">{t("listSeeAll")}</Link>
        </Button>
      )}
    </>
  );
}
