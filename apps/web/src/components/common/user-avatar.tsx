"use client";

import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { apiAssetUrl } from "@/lib/directory";
import { useLocale } from "@/lib/i18n";
import { mascotAvatarUrl } from "@/lib/mascot-avatar";
import { cn } from "@/lib/utils";

const OPEN_DELAY_MS = 400;
/** Time for the pointer to cross the gap to the photo. */
const CLOSE_DELAY_MS = 150;

/** Whether the photo is a control of its own, or sits inside the link or button of its row. */
export type EnlargePhoto = "control" | "nested";

/** H36, H22 */
function EnlargeablePhoto({
  mode,
  name,
  src,
  loaded,
  className,
  style,
  children,
}: {
  mode: EnlargePhoto;
  name: string;
  src: string;
  loaded: boolean;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pressedBy = useRef("");

  const show = useCallback((next: boolean, delay = 0) => {
    clearTimeout(timer.current);
    if (delay) timer.current = setTimeout(() => setOpen(next), delay);
    else setOpen(next);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    // Inside a row's link the photo takes no focus, so it follows the focus of that link.
    const focusable = trigger.current?.closest<HTMLElement>("a, button");
    if (!loaded || !focusable) return;
    const onFocus = () => {
      if (focusable.matches(":focus-visible")) show(true, OPEN_DELAY_MS);
    };
    const onBlur = () => show(false);
    focusable.addEventListener("focus", onFocus);
    focusable.addEventListener("blur", onBlur);
    return () => {
      focusable.removeEventListener("focus", onFocus);
      focusable.removeEventListener("blur", onBlur);
    };
  }, [loaded, show]);

  const hover = {
    onPointerEnter: (event: React.PointerEvent) => {
      if (loaded && event.pointerType !== "touch") show(true, OPEN_DELAY_MS);
    },
    onPointerLeave: (event: React.PointerEvent) => {
      if (event.pointerType !== "touch") show(false, CLOSE_DELAY_MS);
    },
  };
  const press = {
    onPointerDown: (event: React.PointerEvent) => {
      pressedBy.current = event.pointerType;
    },
    onClick: (event: React.MouseEvent) => {
      const by = pressedBy.current;
      pressedBy.current = "";
      if (mode === "nested") {
        if (!loaded || by !== "touch") return;
        event.preventDefault();
        event.stopPropagation();
      }
      const hovers = by === "mouse" || by === "pen";
      show(hovers || !open);
    },
  };
  const box = cn("inline-flex size-8 shrink-0 rounded-full", className);

  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverAnchor asChild>
        {mode === "control" ? (
          <PlainButton
            ref={(node) => {
              trigger.current = node;
            }}
            aria-label={t("enlargePhotoOf", { name })}
            aria-expanded={open}
            disabled={!loaded}
            className={cn("touch-target cursor-zoom-in disabled:cursor-default", box)}
            style={style}
            {...hover}
            {...press}
          >
            {children}
          </PlainButton>
        ) : (
          <span
            ref={(node) => {
              trigger.current = node;
            }}
            data-enlarges={loaded || undefined}
            className={box}
            style={style}
            {...hover}
            {...press}
          >
            {children}
          </span>
        )}
      </PopoverAnchor>
      <PopoverContent
        role="img"
        aria-label={name}
        // Below: the row above often holds the links and buttons of the record.
        side="bottom"
        className="size-20 overflow-hidden rounded-full p-0"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onInteractOutside={(event) => {
          if (trigger.current?.contains(event.target as Node)) event.preventDefault();
        }}
        // The press would take the focus from the row, which closes the photo before its own click.
        onMouseDown={(event) => event.preventDefault()}
        // React bubbles this click to the row's link, which would open the record.
        onClick={(event) => {
          event.stopPropagation();
          show(false);
        }}
        {...hover}
      >
        <Avatar className="size-full">
          <AvatarImage src={src} alt="" />
        </Avatar>
      </PopoverContent>
    </Popover>
  );
}

/**
 * #934. `image` is the authenticated photo route; the object itself is never public. The fallback
 * mascot and color are deterministic, so one person looks the same everywhere.
 */
export function UserAvatar({
  name,
  userId,
  image,
  className,
  style,
  decorative = false,
  presenceLabel,
  enlarge,
}: {
  name: string;
  userId?: string | number;
  image: string | null | undefined;
  className?: string;
  style?: React.CSSProperties;
  /** Next to a visible name the photo adds nothing for screen readers. */
  decorative?: boolean;
  presenceLabel?: string;
  /** Shows a larger photo on hover, focus or tap. The mascot never grows. */
  enlarge?: EnlargePhoto;
}) {
  const fallback = mascotAvatarChoice(userId, name);
  const src = image ? apiAssetUrl(image) : null;
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const enlarges = Boolean(enlarge && src);
  const picture = (
    <Avatar
      className={enlarges ? "size-full" : className}
      style={enlarges ? undefined : style}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : name}
    >
      {src ? (
        <AvatarImage
          src={src}
          alt={decorative ? "" : name}
          onLoadingStatusChange={(status) => setLoadedSrc(status === "loaded" ? src : null)}
        />
      ) : null}
      <AvatarFallback className="overflow-hidden" style={{ backgroundColor: fallback.background }}>
        <Image
          src={mascotAvatarUrl(userId, name)}
          width={384}
          height={384}
          unoptimized
          alt=""
          className="size-full object-cover"
        />
      </AvatarFallback>
    </Avatar>
  );
  const avatar =
    enlarge && src ? (
      <EnlargeablePhoto
        mode={enlarge}
        name={name}
        src={src}
        loaded={loadedSrc === src}
        className={className}
        style={style}
      >
        {picture}
      </EnlargeablePhoto>
    ) : (
      picture
    );
  return presenceLabel ? (
    <span className="relative inline-flex shrink-0">
      {avatar}
      <span className="absolute -end-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-background bg-success">
        <span className="sr-only">{presenceLabel}</span>
      </span>
    </span>
  ) : (
    avatar
  );
}
