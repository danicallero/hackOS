import type { ReactNode } from "react";

// Use with `vi.mock("next/link", () => import("@/test/next-link-mock"))`.
export default function Link({ href, children, ...rest }: { href: string; children: ReactNode }) {
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}
