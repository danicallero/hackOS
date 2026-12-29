import {
  BRAND_DRAWING_TYPES,
  BRAND_FILE_MAX_MB,
  type BrandFile,
  type BrandFileList,
  type BrandPlace,
} from "@hackos/shared/brand";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { api, apiFile, apiFileError, apiUpload, type TransferOptions } from "@/lib/api";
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
  read: (slot: string, signal: AbortSignal) => apiFile(filePath(slot), signal),
  previewError: (slot: string) => apiFileError(filePath(slot)),
};

/** The hash makes a replaced file a new address. */
export const brandFileUrl = ({ slot, sha256 }: BrandFile) =>
  viewedFileUrl(filePath(slot), { v: sha256 });

const DRAWING_ACCEPT = BRAND_DRAWING_TYPES.join(",");
const FONT_ACCEPT = ".ttf,.otf";
export const BRAND_FILE_ACCEPT = `${DRAWING_ACCEPT},${FONT_ACCEPT}`;

const isFont = ({ group }: BrandPlace) => group === "fonts";
export const brandAcceptFor = (place: BrandPlace) => (isFont(place) ? FONT_ACCEPT : DRAWING_ACCEPT);

/** Browsers give a font different types, or none, so it goes by its name. */
const fontTypes = ({ name, type }: File) =>
  FONT_ACCEPT.split(",").some((extension) => name.toLowerCase().endsWith(extension)) ? [type] : [];

export const brandFileRefusal = (place: BrandPlace, file: File) =>
  uploadRefusal(file, {
    ...(isFont(place)
      ? { types: fontTypes(file), unsupported: ERROR_REASONS.BRAND_FONT_UNSUPPORTED }
      : { types: BRAND_DRAWING_TYPES, unsupported: ERROR_REASONS.BRAND_FILE_UNSUPPORTED }),
    maxMb: BRAND_FILE_MAX_MB,
  });
