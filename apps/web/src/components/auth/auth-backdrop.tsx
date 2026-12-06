import Image from "next/image";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";

/**
 * The deployment's flying figure perched on the card's corner (wings alternate
 * unless reduced motion is requested) and its landmark beside the card on wide
 * screens. Decorative; place inside the card's relative wrapper.
 */
export function AuthBackdrop() {
  if (!BRAND_ARTWORK) return null;
  const { flyer, landmark } = BRAND_ARTWORK;
  return (
    <div aria-hidden="true" className="pointer-events-none">
      <div className="absolute -top-20 right-4 w-28 sm:-top-24 sm:right-8 sm:w-36">
        <Image {...flyer.up} alt="" className="auth-flap-up w-full" priority />
        <Image {...flyer.down} alt="" className="auth-flap-down absolute inset-0 w-full" />
      </div>
      <Image
        {...landmark}
        alt=""
        sizes="16rem"
        className="absolute right-full bottom-0 mr-4 hidden h-60 w-auto xl:block"
      />
    </div>
  );
}
