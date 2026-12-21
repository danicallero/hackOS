"use client";

// H29-H39, docs/judging-demo.md

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { isFromBuilder, type JudgingDemoForm, readJudgingDemoForm } from "@/lib/judging-demo-form";
import { nativeProjects, type ProjectDefinition } from "@/lib/native-projects";
import { useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { JUDGING_ANCHORS, judgingAnchor } from "../judging-anchors";
import { JudgingSourceProvider } from "../judging-source";
import { JudgingWorkspace } from "../judging-workspace";
import { buildDemoContent } from "./content";
import { createDemoSource } from "./demo-source";
import { JudgingDemoEngine } from "./engine";
import { JudgingTour } from "./judging-tour";
import { useCanUseJudging, useCanUseJudgingDemo } from "./use-demo-access";

/** Same cadence as the API's queue pump. */
const TICK_MS = 5_000;

interface JudgingDemoValue {
  engine: JudgingDemoEngine;
  reset: () => void;
  startTour: () => void;
}

const JudgingDemoContext = createContext<JudgingDemoValue | null>(null);

export function useJudgingDemo(): JudgingDemoValue {
  const value = useContext(JudgingDemoContext);
  if (!value) throw new Error("useJudgingDemo needs to be inside JudgingDemo");
  return value;
}

export function JudgingDemo({ children }: { children?: React.ReactNode }) {
  const { t, language } = useLocale();
  const canUse = useCanUseJudgingDemo();
  const searchParams = useSearchParams();
  const [judgingForm] = useState(() => readJudgingDemoForm(searchParams));
  const [fromBuilder] = useState(() => isFromBuilder(searchParams));
  const form = useServerResource(["project-form"], () => nativeProjects.definition(), {
    enabled: canUse,
  });
  const [run, setRun] = useState(0);
  const { open: sidebarOpen, setOpen: setSidebarOpen } = useSidebar();
  const initialSidebar = useRef(sidebarOpen);

  if (!canUse) return <AccessDenied ask={t("judgingAccessDeniedDesc")} />;
  if (form.error)
    return (
      <ContextualError
        message={apiErrorText(form.error, t, t("couldNotLoadProject"))}
        onRetry={canRetry(form.error) ? form.reload : undefined}
      />
    );
  if (!form.data)
    return (
      <SkeletonRegion>
        <SkeletonRows rows={5} meta />
      </SkeletonRegion>
    );
  if (judgingForm === null)
    return (
      <EmptyState
        art="warning"
        title={t("judgingDemoFormGone")}
        description={t("judgingDemoFormGoneDesc")}
        action={
          <Button variant="outline" asChild>
            {/* A full load: the page reads its form once. */}
            <a href="/judging/demo">{t("judgingDemoOpen")}</a>
          </Button>
        }
      />
    );
  return (
    <JudgingDemoRun
      // Remount per language: the invented teams are written in it.
      key={`${language}-${run}`}
      definition={form.data}
      judgingForm={judgingForm}
      fromBuilder={fromBuilder}
      onReset={() => {
        // View project collapses the sidebar; a new run starts without it.
        setSidebarOpen(initialSidebar.current);
        setRun((current) => current + 1);
      }}
    >
      {children}
    </JudgingDemoRun>
  );
}

function JudgingDemoRun({
  definition,
  judgingForm,
  fromBuilder,
  onReset,
  children,
}: {
  definition: ProjectDefinition;
  judgingForm: JudgingDemoForm | undefined;
  fromBuilder: boolean;
  onReset: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  const { me } = useSessionContext();
  const [content] = useState(() => buildDemoContent(t, judgingForm));
  const [engine] = useState(
    () =>
      new JudgingDemoEngine(content, {
        id: me?.id ?? 0,
        name: me?.name ?? null,
        surname: me?.surname ?? null,
      }),
  );
  const [source] = useState(() => createDemoSource(engine, content, definition, t));

  useEffect(() => {
    const timer = window.setInterval(() => engine.tick(), TICK_MS);
    return () => window.clearInterval(timer);
  }, [engine]);

  const onResetRef = useRef(onReset);
  useEffect(() => {
    onResetRef.current = onReset;
  }, [onReset]);
  const [tourSeen, setTourSeen] = usePersistedState(`judging-demo-tour:${me?.id ?? 0}`, false, {
    storage: "local",
  });
  const [tour, setTour] = useState(tourSeen ? 0 : 1);
  const value = useMemo(
    () => ({
      engine,
      reset: () => onResetRef.current(),
      startTour: () => setTour((current) => current + 1),
    }),
    [engine],
  );

  return (
    <JudgingDemoContext value={value}>
      <JudgingSourceProvider value={source}>
        <JudgingWorkspace demoControls={<DemoControls fromBuilder={fromBuilder} />} />
        {tour > 0 && (
          <JudgingTour
            key={tour}
            engine={engine}
            onClose={() => {
              setTour(0);
              setTourSeen(true);
            }}
          />
        )}
        {children}
      </JudgingSourceProvider>
    </JudgingDemoContext>
  );
}

function DemoControls({ fromBuilder }: { fromBuilder: boolean }) {
  const { t } = useLocale();
  const canUseJudging = useCanUseJudging();
  const { reset, startTour } = useJudgingDemo();
  return (
    <div
      {...judgingAnchor(JUDGING_ANCHORS.demoBanner)}
      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm whitespace-nowrap"
    >
      <span role="note" title={t("judgingDemoNotice")}>
        <StatusBadge tone="info">
          {t("judgingDemoBadge")}
          <span className="sr-only">: {t("judgingDemoNotice")}</span>
        </StatusBadge>
      </span>
      <Button
        {...judgingAnchor(JUDGING_ANCHORS.demoTour)}
        type="button"
        variant="outline"
        size="xs"
        onClick={startTour}
      >
        {t("judgingTourOpen")}
      </Button>
      <Button
        {...judgingAnchor(JUDGING_ANCHORS.demoReset)}
        type="button"
        variant="ghost"
        size="xs"
        onClick={reset}
      >
        {t("judgingDemoReset")}
      </Button>
      <Button {...judgingAnchor(JUDGING_ANCHORS.demoExit)} variant="ghost" size="xs" asChild>
        <Link
          href={canUseJudging ? "/judging" : sponsorLogisticsHref("challenges")}
          onClick={(event) => {
            // The builder is still open in the tab this one came from.
            if (!fromBuilder || !window.opener) return;
            event.preventDefault();
            window.close();
          }}
        >
          {t("judgingDemoExit")}
        </Link>
      </Button>
    </div>
  );
}
