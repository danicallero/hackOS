import { usePrivateFile } from "@/components/file-viewer";
import { cvFileName } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";

/** #935. */
export function useCvViewer() {
  const { t } = useLocale();
  const file = usePrivateFile({
    errorMessage: t("directoryCvError"),
    missingTitle: t("directoryPersonNotFound"),
    shareLabel: t("directoryCvShare"),
    testID: "cv-viewer",
  });
  return {
    /** `cvPath` is root-relative. */
    open: (title: string, cvPath: string) =>
      file.open({ path: cvPath, fileName: cvFileName(title), mimeType: "application/pdf", title }),
    opening: file.pending !== null,
    viewer: file.viewer,
  };
}
