import { AuthFrame } from "@/components/auth/auth-frame";

/** H1-H5 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <AuthFrame>{children}</AuthFrame>;
}
