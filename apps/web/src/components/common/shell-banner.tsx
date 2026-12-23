import { Alert } from "@/components/ui/alert";

/** Stacks above a hero's tint, which runs up behind it to the window top. */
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
          className={className}
        >
          <p role="status">{children}</p>
        </Alert>
      </div>
    </div>
  );
}
