import {
  BRAND_FILE_MAX_MB,
  BRAND_FILE_TYPES,
  type BrandFile,
  type BrandFileList,
} from "@hackos/shared/brand";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { api, apiFileError, apiUpload, type TransferOptions } from "@/lib/api";
import type { ServerStateKey } from "@/lib/server-state";
import { uploadRefusal } from "@/lib/upload-refusal";
import { viewedFileUrl } from "@/lib/viewed-file-url";

/** #2138 */
export const brandFilesKey: ServerStateKey = ["brand", "files"];

const FILES = "/api/brand/files";
const filePath = (slot: string) => `${FILES}/${encodeURIComponent(slot)}`;

export const brandFilesApi = {
  list: (signal?: AbortSignal) => api.get<BrandFileList>(FILES, { signal }),
  save: (slot: string, file: File, transfer: TransferOptions) => {
    const body = new FormData();
    body.append("file", file);
    return apiUpload<BrandFile>(filePath(slot), body, { ...transfer, method: "PUT" });
  },
  remove: (slot: string) => api.delete<void>(filePath(slot)),
  previewError: (slot: string) => apiFileError(filePath(slot)),
};

/** The hash makes a replaced file a new address. */
export const brandFileUrl = ({ slot, sha256 }: BrandFile) =>
  viewedFileUrl(filePath(slot), { v: sha256 });

export const BRAND_FILE_ACCEPT = BRAND_FILE_TYPES.join(",");

export const brandFileRefusal = (file: File) =>
  uploadRefusal(file, {
    types: BRAND_FILE_TYPES,
    unsupported: ERROR_REASONS.BRAND_FILE_UNSUPPORTED,
    maxMb: BRAND_FILE_MAX_MB,
  });
