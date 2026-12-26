import { useState } from "react";
import { apiErrorText } from "@/lib/api-error-reason";
import { fetchGithubAccount, type GithubAccount, linkGithubAccount } from "@/lib/github";
import { useLocale } from "@/lib/i18n";
import { showFailure } from "@/lib/show-failure";
import { useRead } from "@/lib/use-read";

/** #934: the linked account, read on its own because the card omits it while hidden. */
export function useGithubLink() {
  const { t } = useLocale();
  const [account, setAccount] = useState<GithubAccount | null>(null);
  const [linking, setLinking] = useState(false);
  const { error, retry } = useRead(fetchGithubAccount, setAccount);

  async function link(selectAccount: boolean) {
    setLinking(true);
    try {
      if (await linkGithubAccount(selectAccount)) await retry();
    } catch (cause) {
      showFailure(cause, apiErrorText(cause, t, t("networkingGithubLinkError")), () => {
        void link(selectAccount);
      });
    } finally {
      setLinking(false);
    }
  }

  return { account, linking, link, error, retry };
}
