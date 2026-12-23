"use client";

import { useRouter } from "next/navigation";
import type { ReactNode, Ref } from "react";
import { PageTitle } from "@/components/common/page-title";
import { LinkButton } from "@/components/ui/link-button";
import { Spinner } from "@/components/ui/spinner";
import { Surface } from "@/components/ui/surface";
import { handOverCard, useCardArrival } from "@/lib/card-handover";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface AuthCardProps {
  title: string;
  description?: ReactNode;
  wide?: boolean;
  /** Design specimens use h2; a page keeps the h1 and the tab title. */
  headingLevel?: 1 | 2;
  headingRef?: Ref<HTMLHeadingElement>;
  header?: ReactNode;
  footer?: ReactNode;
  contentClassName?: string;
  children?: ReactNode;
}

export function AuthCard({
  title,
  description,
  wide,
  headingLevel = 1,
  headingRef,
  header,
  footer,
  contentClassName,
  children,
}: AuthCardProps) {
  useCardArrival();
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <Surface
      data-auth-card=""
      padding="none"
      className={cn(
        "shadow-floating flex w-full flex-col gap-(--space-within-section) py-(--inset-overlay)",
        wide ? "max-w-3xl" : "max-w-md",
      )}
    >
      <div className="grid auto-rows-min items-start gap-2 px-(--inset-overlay)">
        {headingLevel === 1 && <PageTitle title={title} />}
        <Heading
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className="type-page-title text-balance"
        >
          {title}
        </Heading>
        {description ? (
          <div className="text-muted-foreground text-pretty text-sm">{description}</div>
        ) : null}
        {header}
      </div>
      {children ? (
        <div className={cn("px-(--inset-overlay)", contentClassName)}>{children}</div>
      ) : null}
      {footer}
    </Surface>
  );
}

export function OrDivider({ className }: { className?: string }) {
  const { t } = useLocale();
  return (
    <div className={cn("text-muted-foreground flex items-center gap-3 text-sm", className)}>
      <span aria-hidden="true" className="bg-border h-px flex-1" />
      {t("orSeparator")}
      <span aria-hidden="true" className="bg-border h-px flex-1" />
    </div>
  );
}

export function AuthFooter({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div data-auth-footer="" className={cn("flex flex-col px-(--inset-overlay)", className)}>
      {children}
    </div>
  );
}

export function AuthCardFooter({ href, children }: { href: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <AuthFooter className="text-muted-foreground items-stretch gap-3 text-center text-sm">
      <OrDivider />
      <LinkButton
        variant="outline"
        className="w-full"
        href={href}
        onNavigate={(event) => {
          event.preventDefault();
          handOverCard(() => router.push(href));
        }}
      >
        {children}
      </LinkButton>
    </AuthFooter>
  );
}

export function AuthLoading({ label }: { label?: string }) {
  const { t } = useLocale();
  return (
    <Surface padding="none" aria-busy="true" className="w-full max-w-md py-(--inset-overlay)">
      <div className="flex flex-col items-start gap-3 px-(--inset-overlay) py-10">
        <Spinner className="size-6" label={label ? undefined : t("loading")} />
        {label && (
          <p role="status" className="text-muted-foreground text-sm">
            {label}
          </p>
        )}
      </div>
    </Surface>
  );
}
