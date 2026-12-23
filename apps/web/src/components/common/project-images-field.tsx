"use client";

// H16: the server sniffs every upload and accepts photos only
// (apps/api/src/modules/projects/files.ts).

import { MAX_IMAGES_PER_FIELD } from "@hackos/shared/forms";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/common/modal";
import { PlainButton } from "@/components/common/plain-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Spinner } from "@/components/ui/spinner";
import { apiUpload } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import {
  compressPhoto,
  PHOTO_MAX_BYTES,
  PICKABLE_PHOTO_TYPES,
  UnsupportedPhotoError,
} from "@/lib/compress-image";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { useOverlayPresence } from "@/lib/use-overlay-presence";

export interface ProjectImageFile {
  objectKey: string;
  url: string;
  thumbnailUrl?: string | null;
  fileName: string;
}

export function ProjectImagesField({
  uploadPath,
  value,
  files,
  onChange,
  disabled,
  maxSizeMb = 5,
  id,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: {
  uploadPath?: string;
  value: string[];
  files: ProjectImageFile[];
  onChange: (keys: string[]) => void;
  disabled?: boolean;
  maxSizeMb?: number;
  id?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploaded, setUploaded] = useState<ProjectImageFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const known = [...files, ...uploaded];
  const photos = value.flatMap((key) => known.find((file) => file.objectKey === key) ?? []);
  const canAdd = !disabled && Boolean(uploadPath) && value.length < MAX_IMAGES_PER_FIELD;
  const [viewing, setViewing] = useState<number | null>(null);
  const presence = useOverlayPresence(
    viewing === null ? null : { index: viewing, photo: photos[viewing] },
  );
  const current = presence.value?.photo;
  const step = (delta: number) =>
    setViewing((index) =>
      index === null ? null : (index + delta + photos.length) % photos.length,
    );

  // The removed photo takes its focused button with it.
  const strip = useRef<HTMLDivElement>(null);
  const removedAt = useRef<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the focus follows the list.
  useEffect(() => {
    if (removedAt.current === null) return;
    const buttons = strip.current?.querySelectorAll<HTMLElement>("[data-photo-remove]") ?? [];
    const target =
      buttons[Math.min(removedAt.current, buttons.length - 1)] ??
      strip.current?.querySelector<HTMLElement>("[data-photo-add]");
    removedAt.current = null;
    target?.focus();
  }, [value]);

  async function upload(list: FileList) {
    if (!uploadPath) return;
    setError(null);
    setUploading(true);
    const keys = [...value];
    try {
      for (const file of [...list].slice(0, MAX_IMAGES_PER_FIELD - keys.length)) {
        const body = new FormData();
        body.append(
          "file",
          await compressPhoto(file, {
            maxBytes: Math.min(maxSizeMb * 1024 * 1024, PHOTO_MAX_BYTES),
          }),
        );
        const result = await apiUpload<ProjectImageFile>(uploadPath, body);
        setUploaded((current) => [...current, result]);
        keys.push(result.objectKey);
        onChange([...keys]);
      }
    } catch (cause) {
      setError(
        cause instanceof UnsupportedPhotoError
          ? t("photoFileHint")
          : apiErrorText(cause, t, t("uploadFailed")),
      );
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div ref={strip} className="space-y-2">
      {canAdd && photos.length === 0 && (
        <Button
          id={id}
          type="button"
          variant="outline"
          loading={uploading}
          data-photo-add=""
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
          aria-invalid={ariaInvalid}
          onClick={() => inputRef.current?.click()}
        >
          <PlusIcon aria-hidden="true" />
          {t("addPhotos")}
        </Button>
      )}
      <div className={photos.length ? "flex snap-x gap-3 overflow-x-auto pb-1" : "hidden"}>
        {photos.map((photo, index) => (
          <figure
            key={photo.objectKey}
            className="bg-muted relative h-36 w-48 shrink-0 snap-start overflow-hidden rounded-surface"
          >
            <PlainButton
              type="button"
              className="focus-visible:ring-ring size-full cursor-zoom-in focus-visible:ring-2 focus-visible:outline-none"
              aria-label={photo.fileName}
              onClick={() => setViewing(index)}
            >
              {/* biome-ignore lint/performance/noImgElement: authenticated API image, not a Next asset */}
              <img
                src={new URL(photo.thumbnailUrl ?? photo.url, API_URL).toString()}
                alt=""
                className="size-full object-cover transition-opacity hover:opacity-90"
              />
            </PlainButton>
            {!disabled && (
              <IconButton
                type="button"
                variant="outline"
                label={`${t("removePhoto")}: ${photo.fileName}`}
                className="absolute top-2 right-2 rounded-full"
                data-photo-remove=""
                onClick={() => {
                  removedAt.current = index;
                  onChange(value.filter((key) => key !== photo.objectKey));
                }}
              >
                <TrashIcon aria-hidden="true" className="size-4" />
              </IconButton>
            )}
          </figure>
        ))}
        {canAdd && photos.length > 0 && (
          <PlainButton
            id={id}
            type="button"
            disabled={uploading}
            data-photo-add=""
            aria-labelledby={ariaLabelledBy}
            aria-describedby={ariaDescribedBy}
            aria-invalid={ariaInvalid}
            aria-label={t("addPhotos")}
            title={t("addPhotos")}
            onClick={() => inputRef.current?.click()}
            className="border-border text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex h-36 w-20 shrink-0 snap-start items-center justify-center rounded-surface border border-dashed transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:opacity-60"
          >
            {uploading ? (
              <Spinner className="size-5" />
            ) : (
              <PlusIcon aria-hidden="true" className="size-5" />
            )}
          </PlainButton>
        )}
      </div>
      <Modal
        open={presence.open}
        onOpenChange={(open) => !open && setViewing(null)}
        title={current?.fileName ?? t("addPhotos")}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") step(-1);
          if (event.key === "ArrowRight") step(1);
        }}
      >
        <div className="relative">
          {current && (
            // biome-ignore lint/performance/noImgElement: authenticated API image, not a Next asset
            <img
              src={new URL(current.url, API_URL).toString()}
              alt={current.fileName}
              className="max-h-[85dvh] w-auto max-w-full object-contain"
            />
          )}
          {photos.length > 1 && (
            <>
              <IconButton
                type="button"
                variant="outline"
                label={t("previousPhoto")}
                className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full"
                onClick={() => step(-1)}
              >
                <CaretLeftIcon aria-hidden="true" />
              </IconButton>
              <IconButton
                type="button"
                variant="outline"
                label={t("nextPhoto")}
                className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full"
                onClick={() => step(1)}
              >
                <CaretRightIcon aria-hidden="true" />
              </IconButton>
              <p className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-scrim px-3 py-1 text-xs text-on-scrim tabular-nums">
                {(viewing ?? 0) + 1} / {photos.length}
              </p>
            </>
          )}
        </div>
      </Modal>
      <input
        ref={inputRef}
        type="file"
        accept={PICKABLE_PHOTO_TYPES.join(",")}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          if (event.target.files?.length) void upload(event.target.files);
        }}
      />
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}
