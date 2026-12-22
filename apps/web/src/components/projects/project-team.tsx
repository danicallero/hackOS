"use client";

import Link from "next/link";
import { ContextualError } from "@/components/common/contextual-error";
import { UserAvatar } from "@/components/common/user-avatar";
import { useServerResource } from "@/hooks/use-server-resource";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { DIARY_KEY, fetchDiary } from "@/lib/diary";
import { useLocale } from "@/lib/i18n";
import type { NativeProject } from "@/lib/native-projects";
import { projectAssetUrl } from "@/lib/project-assets";
import { useSessionContext } from "@/lib/session";

/** H18: the team; a member the reader has in their contacts opens their profile (#935). */
export function ProjectTeam({ members }: { members: NativeProject["members"] }) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const diary = useServerResource(DIARY_KEY, fetchDiary<{ person: { userId: number } | null }>, {
    enabled: Boolean(me?.hasEventAccess),
  });
  const contacts = new Set(diary.data?.items?.map((item) => item.person?.userId));
  const forbidden = diary.error instanceof ApiError && diary.error.status === 403;
  return (
    <>
      <ul className="min-w-0 flex-1 space-y-3 text-sm">
        {members.map((member) => {
          const name = `${member.name ?? ""} ${member.surname ?? ""}`.trim();
          const href = contacts.has(member.userId) ? `/people/${member.userId}` : null;
          return (
            <li key={member.userId} className="flex min-w-0 items-center gap-3">
              <UserAvatar
                userId={member.userId}
                name={name}
                image={member.photoUrl ? projectAssetUrl(member.photoUrl) : null}
                className="size-8"
                decorative
              />
              {href ? (
                <Link href={href} className="min-w-0 wrap-anywhere hover:underline">
                  {name}
                </Link>
              ) : (
                <span className="min-w-0 wrap-anywhere">{name}</span>
              )}
              {member.status === "invited" && (
                <span className="ml-auto shrink-0 text-meta text-muted-foreground">
                  {t("projectMemberInvited")}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {diary.error && !forbidden ? (
        <ContextualError
          message={apiErrorText(diary.error, t, t("couldNotLoadPerson"))}
          error={diary.error}
          onRetry={diary.reload}
        />
      ) : null}
    </>
  );
}
