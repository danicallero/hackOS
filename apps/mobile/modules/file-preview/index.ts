import { NativeModule, requireOptionalNativeModule } from "expo";

export interface RenderedPdf {
  /** Cache directory holding the pages; delete it when the viewer closes. */
  directory: string;
  pages: { uri: string; width: number; height: number }[];
}

declare class FilePreviewModule extends NativeModule<Record<string, never>> {
  /** iOS only; resolves when Quick Look closes. */
  preview(fileUri: string, title: string): Promise<void>;
  /** Android only; JPEG pages `widthPx` wide. */
  renderPdf(fileUri: string, widthPx: number): Promise<RenderedPdf>;
}

/** null in Expo Go, on web and in development clients built before #935's viewer change. */
export default requireOptionalNativeModule<FilePreviewModule>("FilePreview");
