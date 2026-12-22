import Image from "next/image";
import { type ImgHTMLAttributes, type ReactNode, useState } from "react";
import { useLogoBleed } from "@/lib/company";
import { cn } from "@/lib/utils";

/** H44: artwork without a built-in margin is drawn smaller so it never touches its tile. */
export function SponsorLogo({
  logoUrl,
  logoNegativeUrl,
  alt,
  className,
  onError,
  onLoad,
  inset = true,
  fallback,
}: {
  logoUrl: string;
  logoNegativeUrl?: string | null;
  alt: string;
  className?: string;
  onError?: () => void;
  onLoad?: ImgHTMLAttributes<HTMLImageElement>["onLoad"];
  /** Off for text-sized inline marks that sit on no tile. */
  inset?: boolean;
  /** H44 */
  fallback?: ReactNode;
}) {
  const [negativeBroken, setNegativeBroken] = useState(false);
  const [broken, setBroken] = useState(false);
  const negative = negativeBroken ? logoUrl : (logoNegativeUrl ?? logoUrl);
  const positiveBleeds = useLogoBleed(inset ? logoUrl : null);
  const negativeBleeds = useLogoBleed(inset ? negative : null);
  const fail = () => {
    setBroken(true);
    onError?.();
  };

  if (broken && fallback !== undefined) return fallback;
  return (
    <>
      {/* H44: sponsor URLs are user-entered and external, so they cannot be allowlisted. */}
      <Image
        src={logoUrl}
        alt={alt}
        width={1}
        height={1}
        unoptimized
        className={cn("size-auto", className, positiveBleeds && "scale-[0.82]", "dark:hidden")}
        onError={fail}
        onLoad={onLoad}
      />
      <Image
        src={negative}
        alt={alt}
        width={1}
        height={1}
        unoptimized
        className={cn(
          "size-auto",
          className,
          negativeBleeds && "scale-[0.82]",
          "hidden dark:block",
        )}
        onError={() => {
          if (negative !== logoUrl) setNegativeBroken(true);
          else fail();
        }}
        onLoad={onLoad}
      />
    </>
  );
}
