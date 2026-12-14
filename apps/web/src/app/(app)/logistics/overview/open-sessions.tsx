"use client";

import Link from "next/link";
import { useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { MobileRow } from "@/components/common/mobile-row";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { eventDateFormat } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import { logisticsPersonHref, type OpenPresenceSession } from "@/lib/logistics";
import { RecordExitModal } from "./record-exit-modal";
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

function SessionAction({
  session,
  onRecordExit,
}: {
  session: OpenPresenceSession;
  onRecordExit?: () => void;
}) {
  const { t } = useLocale();
  if (session.userId != null) {
    return (
      <Button asChild size="sm" variant="ghost">
        <Link href={logisticsPersonHref(session.userId)}>{t("reviewSession")}</Link>
      </Button>
    );
  }
  if (!onRecordExit) return null;
  return (
    <Button size="sm" variant="ghost" onClick={onRecordExit}>
      {t("registerExit")}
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

export function OpenSessions({
  sessions,
  loading,
  sessionsError,
  canRecordExit,
  onExitRecorded,
}: {
  sessions: OpenPresenceSession[];
  loading: boolean;
  sessionsError: LoadError;
  canRecordExit: boolean;
  onExitRecorded: () => void;
}) {
  const { language, t } = useLocale();
  const timeFmt = eventDateFormat(language, "dayMonthTime");
  const [recordingExit, setRecordingExit] = useState(false);
  const action = (row: OpenPresenceSession) => (
    <SessionAction
      session={row}
      onRecordExit={canRecordExit ? () => setRecordingExit(true) : undefined}
    />
  );

  return (
    <section className="space-y-3">
      <h2 className="type-section-title">{t("openSessions")}</h2>
      <DataTable
        grid="open-session"
        columns={getOpenSessionColumns(t, timeFmt)}
        data={sessions}
        getRowId={(row) => (row.userId != null ? `user:${row.userId}` : `pending:${row.sessionId}`)}
        rowControl={{ width: "w-40", cell: action }}
        renderMobileRow={(row) => (
          <MobileRow
            title={<PersonName session={row} />}
            name={sessionName(row)}
            control={action(row)}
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
        empty={{ title: t("noOpenSessions"), description: t("noOpenSessionsDesc") }}
      />
      {recordingExit && (
        <RecordExitModal
          onClose={() => setRecordingExit(false)}
          onSaved={() => {
            setRecordingExit(false);
            onExitRecorded();
          }}
        />
      )}
    </section>
  );
}
