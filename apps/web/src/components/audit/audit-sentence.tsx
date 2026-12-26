"use client";

import type { AuditRef } from "@hackos/shared/audit-about";
import {
  type AuditPart,
  type AuditReader,
  auditFullSentence,
  auditRefKey,
} from "@hackos/shared/audit-sentence";
import Link from "next/link";
import { useAuditHref } from "@/lib/audit-reader";
import type { AuditRow } from "@/lib/notifications";

/** H53: the entry as a sentence whose people and things open their pages. */
export function AuditSentence({
  row,
  reader,
  people,
}: {
  row: AuditRow;
  reader: AuditReader;
  people?: readonly AuditRef[];
}) {
  const pageOf = useAuditHref();
  const hrefOf = ({ ref }: AuditPart) => {
    const known = ref && reader.names[auditRefKey(ref)];
    return ref && !known?.gone && !known?.hidden ? pageOf(ref, row) : null;
  };
  return auditFullSentence(row, reader, people).map((part, index) => {
    const href = hrefOf(part);
    const key = `${index}:${part.text}`;
    return href ? (
      <Link
        key={key}
        href={href}
        className="underline decoration-border underline-offset-4 hover:decoration-current"
        onClick={(event) => event.stopPropagation()}
      >
        {part.text}
      </Link>
    ) : (
      <span key={key}>{part.text}</span>
    );
  });
}
