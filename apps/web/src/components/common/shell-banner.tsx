import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

/**
 * Stacks above a hero's tint, which runs up behind it to the window top. Its one sentence keeps the
 * action beside it on a phone, where a second row would push every page down.
 */
export function ShellBanner({
  tone,
  icon,
  action,
  className,
  children,
}: {
  tone: "warning" | "info";
  icon: React.ReactNode;
  action: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-shell-notice className="relative z-raised px-4 pt-2 md:px-8">
      <div className="max-w-(--page-width-content)">
        <Alert
          variant={tone === "warning" ? "warning" : "default"}
          role="none"
          icon={icon}
          action={action}
          className={cn("[--message-measure:8rem]", className)}
        >
          <p role="status">{children}</p>
        </Alert>
      </div>
    </div>
  );
}
