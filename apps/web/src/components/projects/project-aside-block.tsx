export function ProjectAsideBlock({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 space-y-2">
      <h2 className="type-subheading">{title}</h2>
      {children}
    </section>
  );
}
