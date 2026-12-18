import type { ReactNode } from "react";
import { View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { MenuView } from "@/components/app-menu";
import { SymbolView } from "@/components/symbol";
import { UserAvatar } from "@/components/user-avatar";
import { useLocale } from "@/lib/i18n";
import { type PublicProfilePhoto, useProfilePhoto } from "@/lib/use-profile-photo";
import { colors } from "@/theme/colors";

/**
 * The account avatar as the control that edits it (#934): tapping opens a
 * native menu to take a photo, choose one, or remove the current one. The
 * avatar shows a spinner while the change is in flight. The native menu owns
 * the press, so the trigger stays a plain view.
 */
export function ProfilePhotoMenu({
  name,
  userId,
  image,
  size,
  testID,
  publicProfile,
  onEnlarge,
  bare = false,
  trigger,
}: {
  name: string;
  userId?: number;
  image: string | null | undefined;
  size: number;
  testID?: string;
  publicProfile?: PublicProfilePhoto;
  /** Opens the photo whole, for anyone who cannot pull the page down to do it. */
  onEnlarge?: () => void;
  /** The page draws the photo itself (the profile's header): only the touch target and badge. */
  bare?: boolean;
  /** A control of its own opens the menu (the photo viewer's edit key) instead of the avatar. */
  trigger?: ReactNode;
}) {
  const { t } = useLocale();
  const { pending, run } = useProfilePhoto(publicProfile);
  const busy = pending !== null;
  const badge = Math.max(22, Math.round(size * 0.3));

  return (
    <MenuView
      shouldOpenOnLongPress={false}
      actions={[
        {
          id: "camera",
          title: t("profilePhotoTake"),
          image: "camera" as const,
          attributes: { disabled: busy },
        },
        {
          id: "library",
          title: t("profilePhotoChoose"),
          image: "photo" as const,
          attributes: { disabled: busy },
        },
        ...(image
          ? [
              {
                id: "remove",
                title: t("profilePhotoRemove"),
                image: "trash" as const,
                attributes: { destructive: true, disabled: busy },
              },
            ]
          : []),
      ]}
      onPressAction={({ nativeEvent }) => {
        const action = nativeEvent.event;
        if (action === "camera" || action === "library" || action === "remove") void run(action);
      }}
    >
      {trigger ?? (
        <View
          accessible
          accessibilityLabel={image ? t("profilePhotoChange") : t("profilePhotoAdd")}
          accessibilityRole="button"
          accessibilityActions={
            onEnlarge ? [{ name: "enlarge", label: t("profilePhotoEnlarge") }] : undefined
          }
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === "enlarge") onEnlarge?.();
          }}
          accessibilityState={{ busy, disabled: busy }}
          style={{ height: size, width: size }}
        >
          {bare ? (
            <View testID={testID} style={{ height: size, width: size }} />
          ) : (
            <UserAvatar
              userId={userId}
              testID={testID}
              name={name}
              image={image}
              size={size}
              persist
            />
          )}
          {busy ? (
            <View
              testID="profile-photo-pending"
              style={{
                alignItems: "center",
                backgroundColor: "rgba(0,0,0,0.35)",
                borderRadius: size / 2,
                bottom: 0,
                justifyContent: "center",
                left: 0,
                position: "absolute",
                right: 0,
                top: 0,
              }}
            >
              <AppActivityIndicator color={colors.accentText} />
            </View>
          ) : (
            <View
              style={{
                alignItems: "center",
                backgroundColor: colors.elevatedSurface,
                borderColor: colors.background,
                borderRadius: badge / 2,
                borderWidth: 2,
                bottom: -2,
                height: badge,
                justifyContent: "center",
                position: "absolute",
                right: -2,
                width: badge,
              }}
            >
              <SymbolView
                accessible={false}
                name="camera.fill"
                size={Math.round(badge * 0.5)}
                tintColor={colors.label}
              />
            </View>
          )}
        </View>
      )}
    </MenuView>
  );
}
