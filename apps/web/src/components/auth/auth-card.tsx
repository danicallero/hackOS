import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { PageTitle } from "@/components/common/page-title";
import { Spinner } from "@/components/common/spinner";
import { Surface } from "@/components/ui/surface";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface AuthCardProps {
  title: string;
  description?: ReactNode;
  /** For a card that holds a reading or a ticket beside its QR; every other card is 448 px. */
  wide?: boolean;
  /** Confirmation states take focus when they appear. */
  headingRef?: Ref<HTMLHeadingElement>;
  /** Extra header content under the title (identity, grants). */
  header?: ReactNode;
  footer?: ReactNode;
  contentClassName?: string;
  children?: ReactNode;
}

/** Shared shell of every unauthenticated screen: titled card, optional footer. */
export function AuthCard({
  title,
  description,
  wide,
  headingRef,
  header,
  footer,
  contentClassName,
  children,
}: AuthCardProps) {
  return (
    <Surface
      padding="none"
      className={cn(
        "shadow-floating flex w-full flex-col gap-(--page-section-gap) py-6",
        wide ? "max-w-3xl" : "max-w-md",
      )}
    >
      <div className="grid auto-rows-min items-start gap-2 px-6">
        <PageTitle title={title} />
        <h1
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className="type-page-title text-balance"
        >
          {title}
        </h1>
        {description ? (
          <div className="text-muted-foreground text-pretty text-sm">{description}</div>
        ) : null}
        {header}
      </div>
      {children ? <div className={cn("px-6", contentClassName)}>{children}</div> : null}
      {footer}
    </Surface>
  );
}

/** A hairline with a centered word, the same rhythm as a form section legend. */
export function OrDivider({ className }: { className?: string }) {
  const { t } = useLocale();
  return (
    <div className={cn("text-muted-foreground flex items-center gap-3 text-sm", className)}>
      <span aria-hidden="true" className="bg-border/60 h-px flex-1" />
      {t("orSeparator")}
      <span aria-hidden="true" className="bg-border/60 h-px flex-1" />
    </div>
  );
}

/** Foot of an `AuthCard`: stacked alternatives under the form. */
export function AuthFooter({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("flex flex-col px-6", className)}>{children}</div>;
}

/**
 * Alternative at the foot of a card: "lead  link", or with `divided` an
 * "— or —" divider above the link.
 */
export function AuthCardFooter({
  lead,
  divided,
  href,
  children,
}: {
  lead?: ReactNode;
  divided?: boolean;
  href: string;
  children: ReactNode;
}) {
  return (
    <AuthFooter
      className={cn(
        "text-muted-foreground items-stretch gap-3 text-center text-sm",
        // The divider is the separator; a card border above it would double the rule.
        !divided && "border-t pt-6",
      )}
    >
      {divided ? <OrDivider /> : lead}
      <Link href={href} className="text-foreground underline underline-offset-4">
        {children}
      </Link>
    </AuthFooter>
  );
}

/** Placeholder card while the session, an invite lookup or an email link loads. */
export function AuthLoading({ label }: { label?: string }) {
  return (
    <Surface padding="none" aria-busy="true" className="w-full max-w-md py-6">
      <div className="flex flex-col items-start gap-3 px-6 py-10">
        <Spinner className="size-6" />
        {label && (
          <p role="status" className="text-muted-foreground text-sm">
            {label}
          </p>
        )}
      </div>
    </Surface>
  );
}
