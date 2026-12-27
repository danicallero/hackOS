import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuthHeader, AuthScreen } from "@/components/auth-ui";
import { ErrorToast, type FormError } from "@/components/error-toast";
import { space } from "@/theme";

/** H4: a password step that opens from sign-in and returns to it. */
export function AuthFormScreen({
  title,
  description,
  error,
  onDismissError,
  onBack,
  children,
}: {
  title: string;
  description?: string;
  error: FormError | null;
  onDismissError: () => void;
  onBack: () => void;
  children: ReactNode;
}) {
  const safe = useSafeAreaInsets();
  return (
    <AuthScreen
      backdrop
      onSwipeBack={onBack}
      toast={
        error ? (
          <ErrorToast error={error} onDismiss={onDismissError} top={safe.top + space.sm} />
        ) : null
      }
    >
      <AuthHeader align="leading" title={title} description={description} />
      <View style={{ gap: 16 }}>{children}</View>
    </AuthScreen>
  );
}
