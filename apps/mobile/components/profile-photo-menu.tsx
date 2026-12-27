import type { ReactNode } from "react";
import { View } from "react-native";
import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { MenuView } from "@/components/app-menu";
import { useInk } from "@/components/form-ink";
import { PersonAvatar } from "@/components/person-avatar";
import { SymbolView } from "@/components/symbol";
import { useLocale } from "@/lib/i18n";
import { type PublicProfilePhoto, useProfilePhoto } from "@/lib/use-profile-photo";
import { colors } from "@/theme/colors";

/** #934: the native menu owns the press, so the trigger stays a plain view. */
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
  /** For anyone who cannot pull the page down to open it. */
  onEnlarge?: () => void;
  /** The page draws the photo itself; only the touch target and badge here. */
  bare?: boolean;
  trigger?: ReactNode;
}) {
  const { t } = useLocale();
  const onDark = useInk().scheme === "dark";
  const { pending, run } = useProfilePhoto(publicProfile);
  const busy = pending !== null;
  const label = image ? t("profilePhotoChange") : t("profilePhotoAdd");
  const badge = Math.max(22, Math.round(size * 0.3));

  return (
    <MenuView
      accessibilityLabel={label}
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
          accessibilityLabel={label}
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
            <PersonAvatar
              userId={userId}
              testID={testID}
              name={name}
              uri={image}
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
              testID="profile-photo-camera"
              style={{
                alignItems: "center",
                backgroundColor: onDark ? colors.onBackdrop : colors.elevatedSurface,
                borderColor: onDark ? colors.onBackdrop : colors.background,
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
                tintColor={onDark ? colors.onBackdropInverse : colors.label}
              />
            </View>
          )}
        </View>
      )}
    </MenuView>
  );
}
