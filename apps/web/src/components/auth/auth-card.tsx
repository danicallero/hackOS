import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { PageTitle } from "@/components/common/page-title";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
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
    <Card>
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

/** "Already have an account? Sign in" style alternative at the foot of a card. */
export function AuthCardFooter({
  lead,
  href,
  children,
}: {
  lead?: ReactNode;
  href: string;
  children: ReactNode;
}) {
  return (
    <CardFooter className="text-muted-foreground flex-col items-center gap-1 border-t text-center text-sm">
      {lead}
      <Link href={href} className="text-foreground underline underline-offset-4">
        {children}
      </Link>
    </CardFooter>
  );
}
