import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { PageTitle } from "@/components/common/page-title";
import { Spinner } from "@/components/common/spinner";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface AuthCardProps {
  title: string;
  description?: ReactNode;
  /** Confirmation states center the heading and take focus when they appear. */
  centered?: boolean;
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
  centered,
  headingRef,
  header,
  footer,
  contentClassName,
  children,
}: AuthCardProps) {
  return (
    <Card className="shadow-floating">
      <CardHeader className={cn(centered && "items-center justify-items-center text-center")}>
        <PageTitle title={title} />
        <h1
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className="type-page-title text-balance"
        >
          {title}
        </h1>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {header}
      </CardHeader>
      {children ? (
        <CardContent className={cn(centered && "text-center", contentClassName)}>
          {children}
        </CardContent>
      ) : null}
      {footer}
    </Card>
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
    <CardFooter
      className={cn(
        "text-muted-foreground flex-col items-stretch gap-3 text-center text-sm",
        // The divider is the separator; a card border above it would double the rule.
        !divided && "border-t",
      )}
    >
      {divided ? <OrDivider /> : lead}
      <Link href={href} className="text-foreground underline underline-offset-4">
        {children}
      </Link>
    </CardFooter>
  );
}

/** Placeholder card while the session, an invite lookup or an email link loads. */
export function AuthLoading({ label }: { label?: string }) {
  return (
    <Card aria-busy="true">
      <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
        <Spinner className="size-6" />
        {label && (
          <p role="status" className="text-muted-foreground text-sm">
            {label}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
