"use client";

// Upload control for the "file" application field kind (H12). The template field
// carries allowed_file_types / max_file_size_mb; the server re-validates both
// (apps/api/src/modules/applications/upload.routes.ts). On success the
// returned object URL is stored as the field's value in the response object.

import { fieldUploadMaxMb } from "@hackos/shared/forms";
import { FileIcon } from "@phosphor-icons/react/dist/csr/File";
import { PaperclipIcon } from "@phosphor-icons/react/dist/csr/Paperclip";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useId, useRef, useState } from "react";
import { FileLink } from "@/components/common/file-link";
import { FieldError } from "@/components/common/form-rows";
import { IconButton } from "@/components/common/icon-button";
import { Button } from "@/components/ui/button";
import { apiUpload } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { compressPhoto, PHOTO_MAX_BYTES, STORED_PHOTO_TYPES } from "@/lib/compress-image";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

export function FileUploadField({
  applicationId,
  uploadPath,
  downloadUrl,
  fileName: knownFileName,
  responseId,
  fieldKey,
  value,
  onChange,
  onBlur,
  allowedTypes,
  maxSizeMb,
  disabled,
  id,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: {
  /** Owning application; the upload route stores the file under this id. */
  applicationId?: number;
  /** H16: projects share the upload control with their own scoped route. */
  uploadPath?: string;
  downloadUrl?: string;
  /** The uploaded file's original name, when the caller knows it (project files, H16). */
  fileName?: string;
  /** Existing response being corrected by staff; absent for applicant-owned uploads. */
  responseId?: number;
  /** Template field key the upload is attached to, used in the upload route path. */
  fieldKey: string;
  /** The stored object URL, or "" when nothing is uploaded yet. */
  value: string;
  onChange: (url: string) => void;
  onBlur?: () => void;
  /** File extensions accepted (e.g. [".pdf", ".png"]); unset allows any type. */
  allowedTypes?: string[];
  /** The field's own limit in MB; never above the upload cap. */
  maxSizeMb?: number;
  disabled?: boolean;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: React.AriaAttributes["aria-invalid"];
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const { t } = useLocale();

  const accept = allowedTypes?.length ? allowedTypes.join(",") : undefined;
  const maxMb = fieldUploadMaxMb({ max_file_size_mb: maxSizeMb });

  async function upload(picked: File) {
    setUploadError(null);
    const file = await shrinkPhoto(picked, allowedTypes, maxMb);
    const ext = `.${(file.name.split(".").pop() ?? "").toLowerCase()}`;
    if (allowedTypes?.length && !allowedTypes.includes(ext)) {
      const message = t("fileTypeNotAllowed", { ext, allowed: allowedTypes.join(", ") });
      setUploadError(message);
      toast.error(message, t("toastUploadFile"));
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      const message = t("fileTooLarge", { maxMb });
      setUploadError(message);
      toast.error(message, t("toastUploadFile"));
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const payload = await toast.promise(
        apiUpload<{ key?: string; objectKey?: string; url?: string }>(
          uploadPath ??
            `/api/applications/${applicationId}/upload/${encodeURIComponent(fieldKey)}${
              responseId === undefined ? "" : `?responseId=${responseId}`
            }`,
          body,
        ),
        {
          compactTitle: t("toastUploadFile"),
          loading: { title: t("uploading"), description: file.name },
          success: { title: t("fileUploaded"), description: file.name },
          error: (error) => ({
            title: apiErrorText(error, t, t("uploadFailed")),
          }),
        },
      );
      // Store the private object key; reads resolve to a presigned URL on demand.
      const key = payload.objectKey ?? payload.key;
      if (!key) throw new Error(t("uploadFailed"));
      setUploadedUrl(payload.url ? new URL(payload.url, API_URL).toString() : null);
      setUploadedName(file.name);
      onChange(key);
      onBlur?.();
      setUploadError(null);
    } catch (error) {
      const message = apiErrorText(error, t, t("uploadFailed"));
      setUploadError(message);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const fileName = value
    ? (uploadedName ?? knownFileName ?? decodeURIComponent(value.split("/").pop() ?? value))
    : null;
  const uploadErrorId = `${id ?? inputId}-upload-error`;
  // A field label names the button, so the caller's wording becomes its description.
  const contextId = ariaLabel && ariaLabelledBy ? `${id ?? inputId}-context` : null;
  const describedBy = [ariaDescribedBy, uploadError ? uploadErrorId : null]
    .filter(Boolean)
    .join(" ");
  const invalid = uploadError ? true : ariaInvalid;

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        id={id ? `${id}-input` : inputId}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        disabled={disabled || uploading}
        aria-labelledby={ariaLabelledBy}
        aria-label={ariaLabel}
        aria-describedby={describedBy || undefined}
        aria-invalid={invalid}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      {value ? (
        <div className="flex items-center gap-2 rounded-control border px-3 py-2 text-sm">
          <FileIcon aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
          <FileLink value={uploadedUrl ?? downloadUrl ?? value} className="min-w-0 flex-1 truncate">
            <span className="truncate">{fileName}</span>
          </FileLink>
          {!disabled && (
            <IconButton
              type="button"
              variant="ghost"
              label={t("removeFile")}
              onClick={() => onChange("")}
            >
              <XIcon aria-hidden="true" className="size-4" />
            </IconButton>
          )}
        </div>
      ) : (
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled || uploading}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={[contextId, describedBy].filter(Boolean).join(" ") || undefined}
          aria-invalid={invalid}
          onClick={() => inputRef.current?.click()}
          loading={uploading}
        >
          <UploadSimpleIcon aria-hidden="true" />
          {ariaLabel && !contextId ? (
            <>
              <span className="sr-only">{ariaLabel}</span>
              <span aria-hidden="true">{t("chooseFile")}</span>
            </>
          ) : (
            t("chooseFile")
          )}
        </Button>
      )}
      {contextId && !value && (
        <span id={contextId} className="sr-only">
          {ariaLabel}
        </span>
      )}
      {uploadError && (
        <FieldError id={uploadErrorId} className="pb-0">
          {uploadError}
        </FieldError>
      )}
      <p className="text-muted-foreground flex items-center gap-1 text-xs">
        <PaperclipIcon aria-hidden="true" className="size-3" />
        {allowedTypes?.length ? allowedTypes.join(", ") : t("anyFile")} · {maxMb} MB
      </p>
    </div>
  );
}

/**
 * A photo over the cap is compressed on device (JPEG when the field accepts
 * it, otherwise its own format) instead of refused; other files are unchanged.
 * A photo that still cannot fit falls through to the size check.
 */
async function shrinkPhoto(file: File, allowedTypes: string[] | undefined, maxMb: number) {
  const maxBytes = Math.min(maxMb * 1024 * 1024, PHOTO_MAX_BYTES);
  if (!STORED_PHOTO_TYPES.includes(file.type) || file.size <= maxBytes) return file;
  const jpeg = !allowedTypes?.length || allowedTypes.some((t) => t === ".jpg" || t === ".jpeg");
  const output = jpeg ? "image/jpeg" : (file.type as "image/png" | "image/webp");
  try {
    return await compressPhoto(file, { maxBytes, output });
  } catch {
    return file;
  }
}
