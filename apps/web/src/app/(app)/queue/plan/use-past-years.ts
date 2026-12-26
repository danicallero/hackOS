"use client";

import { type PastYear, yearOfEdition } from "@hackos/shared/judging-guess";
import type { JudgingPlannerData } from "@hackos/shared/judging-plan";
import { useEffect, useMemo, useState } from "react";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { getPastJudging } from "@/lib/queue";

/** Older years weigh almost nothing. */
const EDITIONS_READ = 4;
const NO_YEARS: PastYear[] = [];

export interface KnownYear {
  past: PastYear;
  /** The edition of this installation, null when it came from a file. */
  edition: string | null;
}

/** The editions of this installation, and the years added from files, kept in this browser. */
export function usePastYears(editions: JudgingPlannerData["pastEditions"]) {
  const [files, setFiles] = usePersistedState<PastYear[]>("judging-past-years", NO_YEARS, {
    storage: "local",
  });
  const [own, setOwn] = useState<KnownYear[]>([]);
  const wanted = JSON.stringify(editions.slice(0, EDITIONS_READ));
  useEffect(() => {
    let current = true;
    const read = (JSON.parse(wanted) as typeof editions).map(async ({ eventKey, name, year }) => ({
      past: yearOfEdition(year, await getPastJudging(eventKey)),
      edition: name,
    }));
    // The guess is a help: without one of the editions it uses the others.
    void Promise.allSettled(read).then((results) => {
      if (current)
        setOwn(results.flatMap((result) => (result.status === "fulfilled" ? result.value : [])));
    });
    return () => {
      current = false;
    };
  }, [wanted]);
  const years = useMemo(() => {
    const covered = new Set(own.map(({ past }) => past.year));
    return [
      ...own,
      ...files.flatMap((past) => (covered.has(past.year) ? [] : [{ past, edition: null }])),
    ].sort((a, b) => b.past.year - a.past.year);
  }, [own, files]);
  return {
    years,
    add: (past: PastYear) =>
      setFiles((now) => [...now.filter((year) => year.year !== past.year), past]),
    remove: (year: number) => setFiles((now) => now.filter((past) => past.year !== year)),
  };
}
