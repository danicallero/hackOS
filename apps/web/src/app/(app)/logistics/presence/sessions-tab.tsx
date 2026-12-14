"use client";

import { DoorOpenIcon } from "@phosphor-icons/react/dist/csr/DoorOpen";
import { UsersIcon } from "@phosphor-icons/react/dist/csr/Users";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import Link from "next/link";
import { ContextualError } from "@/components/common/contextual-error";
import { type Column, DataTable } from "@/components/common/data-table";
import { MobileRow } from "@/components/common/mobile-row";
import { StatCard } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { eventDateFormat } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import type { OpenPresenceSession, PresenceEstimate } from "@/lib/logistics";
import { hoursSince } from "./shared";

type LoadError = { message: string; onRetry: () => void } | undefined;

const sessionName = (row: OpenPresenceSession) =>
  [row.name, row.surname].filter(Boolean).join(" ").trim();

function PersonName({ session }: { session: OpenPresenceSession }) {
  return (
    sessionName(session) || (
      <span className="text-muted-foreground font-mono text-sm">
        {session.userId != null ? `#${session.userId}` : "—"}
      </span>
    )
  );
}

function SessionStatus({ stale }: { stale: boolean }) {
  const { t } = useLocale();
  return (
    <StatusBadge tone={stale ? "warning" : "neutral"}>
      {stale ? t("staleCheck") : t("fresh")}
    </StatusBadge>
  );
}

function ReviewSession({ session }: { session: OpenPresenceSession }) {
  const { t } = useLocale();
  if (session.userId == null) return null;
  return (
    <Button asChild size="sm" variant="ghost">
      <Link href={`/users/${session.userId}?tab=presence`}>{t("reviewSession")}</Link>
    </Button>
  );
}

function getOpenSessionColumns(
  t: Translate,
  timeFmt: Intl.DateTimeFormat,
): Column<OpenPresenceSession>[] {
  return [
    {
      id: "user",
      header: t("columnUser"),
      sortValue: (row) => `${row.surname ?? ""} ${row.name ?? ""}`.trim().toLowerCase(),
      className: "font-medium",
      cell: (row) => <PersonName session={row} />,
    },
    {
      id: "since",
      header: t("columnEntered"),
      sortValue: (row) => row.since,
      className: "tabular-nums",
      cell: (row) => timeFmt.format(new Date(row.since)),
    },
    {
      id: "lastSignal",
      header: t("columnLastSignal"),
      sortValue: (row) => row.lastSignal,
      className: "tabular-nums",
      cell: (row) =>
        `${timeFmt.format(new Date(row.lastSignal))} (${hoursSince(row.lastSignal, t)})`,
    },
    {
      id: "stale",
      header: t("statusColumn"),
      cell: (row) => <SessionStatus stale={row.stale} />,
    },
  ];
}

export function SessionsTab({
  presentCount,
  estimateConnected,
  estimateError,
  sessions,
  loading,
  sessionsError,
}: {
  presentCount: PresenceEstimate["presentCount"] | undefined;
  estimateConnected: boolean;
  estimateError: LoadError;
  sessions: OpenPresenceSession[];
  loading: boolean;
  sessionsError: LoadError;
}) {
  const { language, t } = useLocale();
  const timeFmt = eventDateFormat(language, "dayMonthTime");

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label={t("presentNow")}
          value={presentCount ?? "—"}
          icon={UsersIcon}
          hint={estimateConnected ? t("liveEstimate") : t("reconnectsAutomatically")}
          footer={estimateError && <ContextualError {...estimateError} />}
        />
        <StatCard
          label={t("openSessions")}
          value={sessions.length}
          icon={DoorOpenIcon}
          hint={t("enteredNotExited")}
          footer={sessionsError && <ContextualError {...sessionsError} />}
        />
        <StatCard
          label={t("staleSessions")}
          value={sessions.filter((s) => s.stale).length}
          icon={WarningIcon}
          hint={t("staleSessionsHint")}
          footer={sessionsError && <ContextualError {...sessionsError} />}
        />
      </div>

      <div className="space-y-4">
        <p className="text-muted-foreground text-sm">{t("openSessionsDesc")}</p>
        <DataTable
          grid="open-session"
          columns={getOpenSessionColumns(t, timeFmt)}
          data={sessions}
          getRowId={(row) =>
            row.userId != null ? `user:${row.userId}` : `pending:${row.sessionId}`
          }
          rowControl={{ width: "w-40", cell: (row) => <ReviewSession session={row} /> }}
          renderMobileRow={(row) => (
            <MobileRow
              title={<PersonName session={row} />}
              name={sessionName(row)}
              control={<ReviewSession session={row} />}
            >
              <span className="tabular-nums">
                {t("columnEntered")}: {timeFmt.format(new Date(row.since))}
              </span>
              <span className="tabular-nums">
                {t("columnLastSignal")}: {hoursSince(row.lastSignal, t)}
              </span>
              <SessionStatus stale={row.stale} />
            </MobileRow>
          )}
          loading={loading}
          searchable={(row) => `${row.userId ?? ""} ${row.name ?? ""} ${row.surname ?? ""}`}
          searchPlaceholder={t("filterUsers")}
          pageSize={10}
          error={sessionsError}
          empty={{
            title: t("noOpenSessions"),
            description: t("noOpenSessionsDesc"),
          }}
        />
      </div>
    </div>
  );
}
