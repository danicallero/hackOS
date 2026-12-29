export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[calc(100dvh-var(--cookie-notice-inset,0px))] bg-background text-foreground">
      {children}
    </div>
  );
}
