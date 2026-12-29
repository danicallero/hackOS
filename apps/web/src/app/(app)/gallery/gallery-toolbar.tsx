"use client";

import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ListToolbar } from "@/components/common/list-toolbar";
import { LIST_SEARCH_DEBOUNCE_MS } from "@/hooks/use-list-search";
import { useLocale } from "@/lib/i18n";

export function GalleryToolbar({
  search,
  challengeId,
  winnersOnly,
  challenges,
}: {
  search: string;
  challengeId: string;
  winnersOnly: boolean;
  challenges: { id: number; title: string }[];
}) {
  const { t } = useLocale();
  const router = useRouter();
  const [value, setValue] = useState(search);
  const [pending, startTransition] = useTransition();
  const applied = useRef(search);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Back, Forward and shared links change the URL under the field; our own writes do not.
  useEffect(() => {
    if (search === applied.current) return;
    applied.current = search;
    setValue(search);
  }, [search]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function navigate(
    { text = value, challenge = challengeId, winners = winnersOnly },
    history: "push" | "replace" = "push",
  ) {
    clearTimeout(timer.current);
    applied.current = text.trim();
    const query = new URLSearchParams();
    if (text.trim()) query.set("search", text.trim());
    if (challenge) query.set("challengeId", challenge);
    if (winners) query.set("winnersOnly", "true");
    const target = `/gallery${query.size ? `?${query}` : ""}`;
    if (target === `${window.location.pathname}${window.location.search}`) return;
    startTransition(() => router[history](target, { scroll: false }));
  }

  function type(next: string) {
    setValue(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => navigate({ text: next }, "replace"),
      next ? LIST_SEARCH_DEBOUNCE_MS : 0,
    );
  }

  return (
    <div aria-busy={pending}>
      <ListToolbar
        search={{ label: t("searchProjectsPlaceholder"), value, onValueChange: type }}
        filters={[
          {
            id: "challenge",
            label: t("challenges"),
            icon: TrophyIcon,
            type: "single",
            value: challengeId,
            resetValue: "",
            onChange: (challenge) => navigate({ challenge }),
            options: [
              { value: "", label: t("allChallenges") },
              ...challenges.map((challenge) => ({
                value: String(challenge.id),
                label: challenge.title,
              })),
            ],
          },
          {
            id: "winners",
            label: t("winnersOnly"),
            icon: TrophyIcon,
            type: "multiple",
            value: winnersOnly ? ["true"] : [],
            options: [{ value: "true", label: t("winnersOnly") }],
            onChange: (values) => navigate({ winners: values.includes("true") }),
          },
        ]}
      />
    </div>
  );
}
