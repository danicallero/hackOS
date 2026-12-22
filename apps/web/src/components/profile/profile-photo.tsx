"use client";

import { CameraIcon } from "@phosphor-icons/react/dist/csr/Camera";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useEffect } from "react";
import { FieldError } from "@/components/common/form-rows";
import { Spinner } from "@/components/common/spinner";
import { UserAvatar } from "@/components/common/user-avatar";
import { usePhotoUpload } from "@/components/profile/use-photo-upload";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import { cn } from "@/lib/utils";

const BADGE = cn(
  "bg-background text-foreground border-border absolute -right-1 -bottom-1 flex size-8 items-center justify-center rounded-full border shadow-floating outline-none",
  "hover:bg-muted focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  "disabled:cursor-progress disabled:opacity-70",
);

/**
 * #934. The API stores the photo privately; scanners see it only when the public profile's photo
 * switch is on.
 */
export function ProfilePhoto({
  size = "md",
  variant = "avatar",
  publicProfile,
}: {
  size?: "md" | "lg";
  variant?: "avatar" | "button";
  publicProfile?: { onShown: () => void; onBusyChange: (busy: boolean) => void };
} = {}) {
  const { me, refresh } = useSessionContext();
  const { t } = useLocale();
  const { input, pick, remove, pending, error } = usePhotoUpload(
    "/api/me/photo",
    refresh,
    publicProfile?.onShown,
  );
  const onBusyChange = publicProfile?.onBusyChange;
  useEffect(() => {
    onBusyChange?.(pending !== null);
    return () => onBusyChange?.(false);
  }, [onBusyChange, pending]);
  if (!me) return null;

  const triggerClass = variant === "button" ? buttonVariants({ variant: "outline" }) : BADGE;
  const label = me.image ? t("changePhoto") : t("uploadPhoto");
  const name = [me.name, me.surname].filter(Boolean).join(" ");
  const icon = pending ? <Spinner className="size-4" /> : <CameraIcon className="size-4" />;
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="sr-only">{t("profilePhoto")}</legend>
      {me.image ? <input {...input} /> : null}
      <div className="relative w-fit">
        {variant === "avatar" ? (
          <UserAvatar
            userId={me.id}
            name={name}
            image={me.image}
            className={size === "lg" ? "size-28" : "size-16"}
          />
        ) : null}
        {me.image ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t("changePhoto")}
              disabled={pending !== null}
              className={triggerClass}
            >
              {icon}
              {variant === "button" ? label : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={pick}>
                <UploadSimpleIcon aria-hidden="true" />
                {t("changePhoto")}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => void remove()}>
                <TrashIcon aria-hidden="true" />
                {t("removePhoto")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          // A label, not a button calling `input.click()`: iOS browsers were reported to ignore the scripted
          // click on a hidden input (H15).
          <label
            className={cn(
              triggerClass,
              "cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background",
              pending !== null && "cursor-progress opacity-70",
            )}
          >
            <input
              ref={input.ref}
              type="file"
              accept={input.accept}
              onChange={input.onChange}
              className="sr-only"
              aria-label={t("uploadPhoto")}
              disabled={pending !== null}
            />
            {icon}
            {variant === "button" ? label : null}
          </label>
        )}
      </div>
      {error && <FieldError className="pb-0">{error}</FieldError>}
    </fieldset>
  );
}
