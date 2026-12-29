/** The color that a role has in Discord (H43). */
export function RoleDot({ color }: { color: string | null }) {
  return (
    <span
      aria-hidden="true"
      className="bg-muted-foreground size-2.5 shrink-0 rounded-full"
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}
