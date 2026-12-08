"use client";

import { ContextualError } from "@/components/common/contextual-error";
import { PageRow, RowList } from "@/components/common/page-section";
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
export function ProjectTeam({
  members,
  pendingLabel,
}: {
  members: NativeProject["members"];
  pendingLabel: string;
}) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const diary = useServerResource(DIARY_KEY, fetchDiary<{ person: { userId: number } | null }>, {
    enabled: Boolean(me?.hasEventAccess),
  });
  const contacts = new Set(diary.data?.items?.map((item) => item.person?.userId));
  const forbidden = diary.error instanceof ApiError && diary.error.status === 403;
  return (
    <>
      <RowList>
        {members.map((member) => {
          const name = `${member.name ?? ""} ${member.surname ?? ""}`.trim();
          return (
            <PageRow
              key={member.userId}
              href={contacts.has(member.userId) ? `/people/${member.userId}` : null}
              title={name}
              subtitle={member.status === "invited" ? pendingLabel : null}
              leading={
                <UserAvatar
                  userId={member.userId}
                  name={name}
                  image={member.photoUrl ? projectAssetUrl(member.photoUrl) : null}
                  className="size-10"
                  decorative
                />
              }
            />
          );
        })}
      </RowList>
      {diary.error && !forbidden ? (
        <ContextualError
          message={apiErrorText(diary.error, t, t("couldNotLoadPerson"))}
          onRetry={diary.reload}
        />
      ) : null}
    </>
  );
}
