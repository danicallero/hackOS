import * as ImagePicker from "expo-image-picker";
import { useCallback, useRef, useState } from "react";
import { alert } from "@/lib/alert";
import { showFailure } from "@/lib/show-failure";
import { ApiError } from "./api";
import { type MessageKey, useLocale } from "./i18n";
import { createIdempotencyKey } from "./idempotency-key";
import { useMeContext } from "./me-context";
import { deletePhoto, preparePhoto, uploadPhoto } from "./profile-photo";

export type ProfilePhotoAction = "camera" | "library" | "remove";

/** Where the public profile is edited: what is uploaded there is also shown on the profile. */
export interface PublicProfilePhoto {
  onShown: () => void;
  onBusyChange: (busy: boolean) => void;
  /** The page saves the photo's switch itself, with its other answers. */
  savesSwitch?: boolean;
}

/**
 * Add, replace or remove the account photo (#934). One hook behind every
 * control that edits it. `pending` drives the avatar's loading state and the
 * result refreshes /api/me, whose photo route carries a new `?v=` so every
 * avatar reloads instead of showing the cached image.
 */
export function useProfilePhoto(publicProfile?: PublicProfilePhoto) {
  const { t } = useLocale();
  const { refetch } = useMeContext();
  const [pending, setPending] = useState<ProfilePhotoAction | null>(null);
  const busy = useRef(false);
  const profile = useRef(publicProfile);
  profile.current = publicProfile;

  const run = useCallback(
    async (action: ProfilePhotoAction) => {
      if (busy.current) return;
      busy.current = true;
      setPending(action);
      profile.current?.onBusyChange(true);
      // One key per attempt: a retried request replays instead of re-applying.
      const key = createIdempotencyKey();
      try {
        if (action === "remove") {
          await deletePhoto(key);
        } else {
          if (action === "camera") {
            const permission = await ImagePicker.requestCameraPermissionsAsync();
            if (!permission.granted) {
              alert(t("profilePhotoTitle"), t("profilePhotoCameraDenied"));
              return;
            }
          }
          const options: ImagePicker.ImagePickerOptions = {
            allowsEditing: true,
            aspect: [1, 1],
            mediaTypes: ["images"],
            quality: 1,
          };
          const result =
            action === "camera"
              ? await ImagePicker.launchCameraAsync(options)
              : await ImagePicker.launchImageLibraryAsync(options);
          const asset = result.canceled ? null : result.assets[0];
          if (!asset) return;
          const { current } = profile;
          await uploadPhoto(await preparePhoto(asset), key, !!current && !current.savesSwitch);
          profile.current?.onShown();
        }
        await refetch();
      } catch (cause) {
        showFailure(cause, photoErrorMessage(cause, action, t));
      } finally {
        busy.current = false;
        setPending(null);
        profile.current?.onBusyChange(false);
      }
    },
    [refetch, t],
  );

  return { pending, run };
}

function photoErrorMessage(
  cause: unknown,
  action: ProfilePhotoAction,
  t: (key: MessageKey) => string,
): string {
  if (cause instanceof ApiError && cause.status === 409) return t("profilePhotoAccountRemoving");
  if (cause instanceof ApiError && (cause.status === 400 || cause.status === 413)) {
    return t("profilePhotoRejected");
  }
  return t(action === "remove" ? "profilePhotoRemoveError" : "profilePhotoUploadError");
}
