import { AuthGuard } from "@/components/layout/auth-guard";

/** A popup URL is a bookmarkable route, so it still checks the session. */
export default function PopupLayout({ children }: { children: React.ReactNode }) {
  return <AuthGuard>{children}</AuthGuard>;
}
