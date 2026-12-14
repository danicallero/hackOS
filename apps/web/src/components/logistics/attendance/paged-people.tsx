"use client";

import { useState } from "react";
import { RangePager } from "@/components/common/range-pager";

const PEOPLE_PER_PAGE = 50;

/** The bounded table surface of room configuration. */
export const TABLE_FRAME = "overflow-hidden rounded-lg border";

/** Shows one page of a list already in memory; the pager appears once it does not fit. */
export function PagedPeople<T>({
  people,
  children,
}: {
  people: readonly T[];
  children: (page: readonly T[]) => React.ReactNode;
}) {
  const [requested, setOffset] = useState(0);
  const offset = requested < people.length ? requested : 0;
  return (
    <div className="space-y-3">
      {children(people.slice(offset, offset + PEOPLE_PER_PAGE))}
      {people.length > PEOPLE_PER_PAGE && (
        <RangePager
          offset={offset}
          pageSize={PEOPLE_PER_PAGE}
          total={people.length}
          onOffsetChange={setOffset}
        />
      )}
    </div>
  );
}
