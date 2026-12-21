"use client";

import { useState } from "react";
import { Modal } from "@/components/common/modal";
import { PlainButton } from "@/components/common/plain-button";
import type { NativeProject } from "@/lib/native-projects";
import { projectAssetUrl as assetUrl } from "@/lib/project-assets";
import { cn } from "@/lib/utils";

type ProjectFile = NonNullable<NativeProject["files"]>[number];

/**
 * The project's cover images: the images of the first form field that has any
 * (the organizer decides which question that is, and how many photos it takes).
 * Null when the project has none, so the page can leave the cover out.
 */
export function projectGallery(
  files: NativeProject["files"],
): { fieldKey: string; images: ProjectFile[] } | null {
  const images = files?.filter((file) => file.mimeType.startsWith("image/")) ?? [];
  const first = images[0];
  if (!first) return null;
  return { fieldKey: first.fieldKey, images: images.filter((f) => f.fieldKey === first.fieldKey) };
}

/** One image, or a swipeable strip with dots when there are several; tap to enlarge. */
export function ProjectCarousel({
  images,
  className,
  fit = "cover",
}: {
  images: ProjectFile[];
  className?: string;
  /** `contain` shows whole screenshots on a muted ground; `cover` fills the frame. */
  fit?: "cover" | "contain";
}) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const current = images[open ? index : 0];
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-frame",
        fit === "contain" ? "bg-muted" : "bg-card shadow-overlay",
        className,
      )}
    >
      <ul
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={(event) => {
          const el = event.currentTarget;
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
      >
        {images.map((file) => (
          <li
            key={file.objectKey}
            className={cn(
              "relative w-full shrink-0 snap-center overflow-hidden",
              fit === "contain" ? "aspect-video" : "aspect-[4/3]",
            )}
          >
            {fit === "contain" && (
              // The frame keeps one shape so the page never resizes when a photo loads; leftover
              // space shows a soft copy of the photo rather than an empty band (H18).
              // biome-ignore lint/performance/noImgElement: authenticated project assets.
              <img
                src={assetUrl(file.thumbnailUrl ?? file.url)}
                alt=""
                aria-hidden="true"
                crossOrigin="use-credentials"
                className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-2xl"
              />
            )}
            <PlainButton
              type="button"
              onClick={() => setOpen(true)}
              className="relative block size-full cursor-zoom-in"
              aria-label={file.fileName}
            >
              {/* biome-ignore lint/performance/noImgElement: authenticated project assets. */}
              <img
                src={assetUrl(file.thumbnailUrl ?? file.url)}
                alt=""
                crossOrigin="use-credentials"
                className={cn(
                  "block size-full",
                  fit === "contain" ? "object-contain" : "object-cover",
                )}
              />
            </PlainButton>
          </li>
        ))}
      </ul>
      {images.length > 1 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center"
        >
          <span className="flex gap-(--space-related) rounded-full bg-scrim px-2 py-1 backdrop-blur-sm">
            {images.map((file, i) => (
              <span
                key={file.objectKey}
                className={cn(
                  "size-1.5 rounded-full bg-on-scrim/60 shadow-floating",
                  i === index && "bg-on-scrim",
                )}
              />
            ))}
          </span>
        </div>
      )}
      <Modal open={open} onOpenChange={setOpen} title={current?.fileName ?? ""}>
        {current && (
          // biome-ignore lint/performance/noImgElement: authenticated project assets.
          <img
            src={assetUrl(current.url)}
            alt=""
            crossOrigin="use-credentials"
            className="max-h-[80vh] w-auto max-w-full object-contain"
          />
        )}
      </Modal>
    </div>
  );
}
