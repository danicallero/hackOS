"use client";

import {
  BRAND_FILE_MAX_MB,
  BRAND_FONTS,
  BRAND_GROUPS,
  BRAND_SLOTS,
  BRAND_TITLE_FONT,
  type BrandFile,
  type BrandFont,
  type BrandGroup,
  type BrandPlace,
  brandFontUsed,
  brandPlaceOfFile,
} from "@hackos/shared/brand";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertModal } from "@/components/common/alert-modal";
import { PartOfTotal } from "@/components/common/part-of-total";
import { AnnotatedSection, SettingsSections } from "@/components/common/settings-layout";
import { TransferList } from "@/components/common/transfer-list";
import { UploadButton } from "@/components/common/upload-button";
import { FieldError } from "@/components/ui/field-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { BRAND_FILE_ACCEPT, brandAcceptFor, brandFilesApi, brandFilesKey } from "@/lib/brand-files";
import { brandSlotName } from "@/lib/brand-slot-name";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { BrandColorsForm } from "./brand-colors-form";
import { BrandSlotTile, brandSlotButtonId } from "./brand-slot-tile";
import { SettingsLoadState } from "./settings-load-state";
import { type BrandUpload, useBrandUploads } from "./use-brand-uploads";

const GROUP_TITLES: Record<BrandGroup, MessageKey> = {
  logos: "brandLogos",
  characters: "brandCharacters",
  illustrations: "brandIllustrations",
  partners: "brandPartners",
};
const measuresOf = ({ width, height }: Pick<BrandFile, "width" | "height">) =>
  `${Math.round(width ?? 0)} × ${Math.round(height ?? 0)}`;
const GRID = "grid grid-cols-2 gap-4 sm:grid-cols-3";

/** The files whose name says one slot that no other of them says, and the names of the rest. */
function matchByName(files: readonly File[]) {
  const named = files.map((file) => ({ file, slot: brandPlaceOfFile(file.name) }));
  const isAlone = (slot: BrandPlace) => named.filter((other) => other.slot === slot).length === 1;
  const uploads = named.filter(
    (candidate): candidate is BrandUpload => candidate.slot !== null && isAlone(candidate.slot),
  );
  const taken = new Set(uploads.map(({ file }) => file));
  return { uploads, unmatched: files.filter((file) => !taken.has(file)).map(({ name }) => name) };
}

/** #2138: what campaign pieces of this edition are drawn with. */
export function BrandTab({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) {
  const [colorsDirty, setColorsDirty] = useState(false);
  const [filesBusy, setFilesBusy] = useState(false);
  const isDirty = colorsDirty || filesBusy;
  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);
  return (
    <SettingsSections>
      <BrandColorsForm onDirtyChange={setColorsDirty}>
        <BrandFiles onBusyChange={setFilesBusy} />
      </BrandColorsForm>
    </SettingsSections>
  );
}

function BrandFiles({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const { t } = useLocale();
  const { data, error, reload, refresh } = useServerResource(brandFilesKey, brandFilesApi.list);
  const { transfers, start } = useBrandUploads(refresh);
  const [unmatched, setUnmatched] = useState<readonly string[]>([]);
  const [replacing, setReplacing] = useState<readonly BrandUpload[] | null>(null);
  const [deleting, setDeleting] = useState<BrandPlace | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const picked = useRef<BrandPlace | null>(null);

  const { busy } = transfers;
  useEffect(() => onBusyChange(busy), [busy, onBusyChange]);

  if (!data) {
    return (
      <SettingsLoadState error={error} errorKey="couldNotLoadBrand" onRetry={reload}>
        <div className={GRID}>
          {["a", "b", "c", "d", "e", "f"].map((key) => (
            <Skeleton key={key} className="aspect-4/3 w-full" />
          ))}
        </div>
      </SettingsLoadState>
    );
  }

  const files = new Map(data.items.map((file) => [file.slot, file]));

  function uploadMany(chosen: readonly File[]) {
    const { uploads, unmatched: names } = matchByName(chosen);
    setUnmatched(names);
    if (uploads.some(({ slot }) => files.has(slot.key))) setReplacing(uploads);
    else start(uploads);
  }

  const tileOf = (place: BrandPlace, detail?: string) => (
    <BrandSlotTile
      key={place.key}
      slot={place}
      file={files.get(place.key) ?? null}
      detail={detail}
      onPick={() => {
        picked.current = place;
        if (!picker.current) return;
        picker.current.accept = brandAcceptFor(place);
        picker.current.click();
      }}
      onDelete={() => setDeleting(place)}
    />
  );

  /** What the pieces use while the edition has no file there. */
  function fontInstead(font: BrandFont): string | undefined {
    const used = brandFontUsed(font, (key) => files.has(key));
    if (used === font) return undefined;
    const hackos = font === BRAND_TITLE_FONT ? "Arvo" : "Inter";
    return t("brandFontInUse", { name: used ? brandSlotName(used, t) : hackos });
  }

  return (
    <>
      <div
        className={cn(
          "space-y-3 border-t pt-(--space-within-section)",
          transfers.transfers.length > 0 && "sticky top-0 z-raised bg-background pb-2",
        )}
      >
        <UploadButton variant="outline" accept={BRAND_FILE_ACCEPT} onFiles={uploadMany} />
        <p className="text-pretty type-meta">
          {t("brandFileLimits", { maxMb: BRAND_FILE_MAX_MB })}
        </p>
        <TransferList queues={[{ transfers, failed: t("uploadFailed") }]} />
        {unmatched.length > 0 && (
          <FieldError className="wrap-anywhere">
            {t("brandFilesUnmatched", { names: unmatched.join(", ") })}
          </FieldError>
        )}
      </div>
      <input
        ref={picker}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="brand-slot-file"
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          if (file && picked.current) start([{ slot: picked.current, file }]);
          event.target.value = "";
        }}
      />
      <AnnotatedSection title={t("brandFonts")}>
        <ul className={GRID}>{BRAND_FONTS.map((font) => tileOf(font, fontInstead(font)))}</ul>
      </AnnotatedSection>
      {BRAND_GROUPS.map((group) => {
        const slots = BRAND_SLOTS.filter((slot) => slot.group === group);
        const part = slots.filter(({ key }) => files.has(key)).length;
        const total = slots.length;
        return (
          <AnnotatedSection
            key={group}
            title={
              <span className="flex items-baseline gap-2">
                {t(GROUP_TITLES[group])}
                <PartOfTotal
                  part={part}
                  total={total}
                  label={t("brandUploadedOf", { part, total })}
                  className="type-meta"
                />
              </span>
            }
          >
            <ul className={GRID}>
              {slots.map((slot) => tileOf(slot, measuresOf(files.get(slot.key) ?? slot)))}
            </ul>
          </AnnotatedSection>
        );
      })}
      <AlertModal
        open={replacing !== null}
        onOpenChange={(open) => !open && setReplacing(null)}
        title={t("brandReplaceManyTitle")}
        description={t("brandReplaceManyDesc", {
          names: (replacing ?? [])
            .filter(({ slot }) => files.has(slot.key))
            .map(({ slot }) => brandSlotName(slot, t))
            .join("; "),
        })}
        cancelLabel={t("cancel")}
        confirmLabel={t("brandReplace")}
        destructive
        autoClose
        onConfirm={() => replacing && start(replacing)}
      />
      <DeleteBrandFile
        slot={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={async (slot) => {
          await reload();
          // Its menu went away with the file.
          document.getElementById(brandSlotButtonId(slot))?.focus();
        }}
      />
    </>
  );
}

function DeleteBrandFile({
  slot,
  onClose,
  onDeleted,
}: {
  slot: BrandPlace | null;
  onClose: () => void;
  onDeleted: (slot: BrandPlace) => Promise<void>;
}) {
  const { t } = useLocale();
  const [pending, setPending] = useState(false);

  async function remove() {
    if (!slot) return;
    setPending(true);
    try {
      await brandFilesApi.remove(slot.key);
      // Until it is closed, the dialog takes back any focus.
      flushSync(onClose);
      await onDeleted(slot);
    } catch (err) {
      onClose();
      toast.error(apiErrorText(err, t, t("couldNotDeleteBrandFile")), t("deleteAction"));
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertModal
      open={slot !== null}
      onOpenChange={(open) => !open && onClose()}
      title={t("brandDeleteTitle", { name: slot ? brandSlotName(slot, t) : "" })}
      description={t("brandDeleteDesc")}
      cancelLabel={t("cancel")}
      confirmLabel={t("deleteAction")}
      destructive
      pending={pending}
      onConfirm={() => void remove()}
    />
  );
}
