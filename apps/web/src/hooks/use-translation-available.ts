import { useServerResource } from "@/hooks/use-server-resource";
import { translationsApi } from "@/lib/translations";

/** False until a provider is confirmed: a deployment may have none. */
export function useTranslationAvailable(): boolean {
  const { data } = useServerResource(["translations", "availability"], (signal) =>
    translationsApi.availability(signal),
  );
  return data?.available === true;
}
