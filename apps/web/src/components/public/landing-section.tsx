import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import Link from "next/link";
import type { ReactNode } from "react";

/** H49: one topic across the page, its title beside its content from 1024 px. */
export function LandingSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      tabIndex={-1}
      aria-labelledby={`${id}-title`}
      className="landing-section grid grid-cols-1 gap-(--space-within-section) border-t py-10 outline-none lg:grid-cols-3 lg:py-16"
    >
      <h2
        id={`${id}-title`}
        className="font-display text-2xl font-normal text-balance wrap-anywhere sm:text-4xl"
      >
        {title}
      </h2>
      {/* Lifts the first row, which has its own padding, level with the title. */}
      <div className="min-w-0 lg:col-span-2 lg:-mt-3">{children}</div>
    </section>
  );
}

export function LandingRow({
  href,
  leading,
  title,
  detail,
  trailing,
}: {
  href: string;
  leading?: ReactNode;
  title: string;
  detail: string;
  trailing?: ReactNode;
}) {
  return (
    <div className="list-row">
      <Link
        href={href}
        className="row-target group flex min-w-0 items-center gap-(--space-within-section) py-4"
      >
        {leading}
        <span className="min-w-0 flex-1">
          <span className="block type-section-title wrap-anywhere">{title}</span>
          <span className="text-muted-foreground line-clamp-2 text-sm wrap-anywhere">{detail}</span>
        </span>
        {trailing}
        <CaretRightIcon
          aria-hidden="true"
          className="text-muted-foreground size-5 shrink-0 transition-transform group-hover:translate-x-0.5"
        />
      </Link>
    </div>
  );
}
