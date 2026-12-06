import Image from "next/image";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";

/**
 * The deployment's flying figure resting on the card's top edge; its wings
 * alternate unless reduced motion is requested. Decorative: place it inside
 * the card's relative wrapper.
 */
export function AuthBackdrop() {
  if (!BRAND_ARTWORK) return null;
  const { flyer } = BRAND_ARTWORK;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute right-6 bottom-full w-24 sm:w-28"
    >
      <Image {...flyer.up} alt="" className="auth-flap-up w-full" priority />
      <Image {...flyer.down} alt="" className="auth-flap-down absolute inset-0 w-full" />
    </div>
  );
}
