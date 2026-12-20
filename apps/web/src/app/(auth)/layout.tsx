import { AuthFrame } from "@/components/auth/auth-frame";

/** Shell for unauthenticated flows (H1-H5); every auth screen renders inside it. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <AuthFrame>{children}</AuthFrame>;
}
