import Image from "next/image";
import { BRAND_ARTWORK } from "@/lib/brand-artwork";

export function FooterMascot() {
  if (!BRAND_ARTWORK) return null;
  return (
    <Image
      {...BRAND_ARTWORK.mascot}
      alt=""
      aria-hidden="true"
      sizes="9rem"
      className="pointer-events-none absolute right-8 bottom-full hidden h-32 w-auto translate-y-[3.5%] select-none md:block lg:right-16 lg:h-40"
    />
  );
}
