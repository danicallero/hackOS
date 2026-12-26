"use client";

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useNow } from "@/hooks/use-now";
import { fetchRsvps, rsvpsKey } from "@/hooks/use-rsvps";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import type { MyResponseDetail, MyResponseSummary, PublicForm } from "@/lib/my-applications";
import { fetchMyProjects, MY_PROJECTS_KEY } from "@/lib/native-projects";
import { mayNeedPlace, nextSteps } from "@/lib/next-steps";
import {
  fetchPublicApplications,
  fetchPublicEvent,
  PUBLIC_APPLICATIONS_KEY,
  PUBLIC_EVENT_KEY,
} from "@/lib/public-content";
import { useSessionContext } from "@/lib/session";

/** H12, H15, H20, H38, H59. */
export function useNextSteps() {
  const { me } = useSessionContext();
  const now = useNow(60_000);
  const applications = useLiveQuery(
    (signal) => api.get<{ responses: MyResponseSummary[] }>("/api/me/applications", { signal }),
    REALTIME_SCOPES.PERSONAL,
    [EVENTS.USER_NOTIFICATION, EVENTS.USER_SESSION_CHANGED],
    { resourceKey: ["me-applications"], enabled: !!me },
  );
  const seeksPlace = mayNeedPlace(me);
  const forms = useServerResource(PUBLIC_APPLICATIONS_KEY, fetchPublicApplications<PublicForm>, {
    enabled: seeksPlace,
  });
  const hasProject = me?.hasProject ?? false;
  const projects = useLiveQuery(
    fetchMyProjects,
    REALTIME_SCOPES.PERSONAL,
    [EVENTS.USER_QUEUE_CALLED, EVENTS.USER_QUEUE_CHANGED],
    { resourceKey: MY_PROJECTS_KEY, enabled: hasProject },
  );
  const event = useServerResource(PUBLIC_EVENT_KEY, fetchPublicEvent, { enabled: hasProject });
  const attends = me?.hasEventAccess ?? false;
  const rsvps = useServerResource(rsvpsKey(me?.id ?? null), fetchRsvps, {
    enabled: attends,
    namedByAccount: true,
  });
  const acceptedForm = applications.data?.responses.find(
    (response) => response.status === "accepted",
  )?.application_id;
  const accepted = useServerResource(
    ["me-application", acceptedForm ?? null],
    (signal) => api.get<MyResponseDetail>(`/api/applications/${acceptedForm}/response`, { signal }),
    { enabled: acceptedForm !== undefined },
  );

  const reads = [
    applications,
    ...(seeksPlace ? [forms] : []),
    ...(hasProject ? [projects, event] : []),
    ...(attends ? [rsvps] : []),
  ];
  const failed = reads.find((read) => read.error && !read.data);
  return {
    steps: me
      ? nextSteps({
          me,
          responses: applications.data?.responses ?? [],
          forms: forms.data?.applications ?? [],
          projects: hasProject ? (projects.data?.projects ?? []) : [],
          rsvps: attends ? (rsvps.data?.items ?? []) : [],
          event: event.data,
          now,
        })
      : [],
    confirmBy: { formId: acceptedForm, at: accepted.data?.confirmation_expires_at ?? null },
    loading: !me || reads.some((read) => read.loading && !read.data && !read.error),
    error: failed?.error ?? null,
    retry: () =>
      Promise.all([
        applications.refetch(),
        ...(seeksPlace ? [forms.reload()] : []),
        ...(hasProject ? [projects.refetch(), event.reload()] : []),
        ...(attends ? [rsvps.reload()] : []),
      ]),
  };
}
