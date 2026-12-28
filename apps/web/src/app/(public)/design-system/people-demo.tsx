"use client";

import { dateFormat } from "@hackos/shared/intl";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import type { Dispatch, SetStateAction } from "react";
import { type Column, ROW_META } from "@/components/common/data-table";
import type { RowAction } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { useLocale } from "@/lib/i18n";
import { SAMPLE_ROLE_LABELS, type SamplePerson } from "./samples";

/** The sample people of every list and table example. */
export function PersonStatus({ confirmed }: { confirmed: boolean }) {
  const { t } = useLocale();
  if (confirmed) return <span className="text-sm">{t("confirmed")}</span>;
  return <StatusBadge tone="warning">{t("designSystemSampleWaiting")}</StatusBadge>;
}

export function usePersonColumns(): Column<SamplePerson>[] {
  const { t, language } = useLocale();
  const joined = dateFormat(language, { day: "numeric", month: "short" });
  return [
    {
      id: "name",
      header: t("name"),
      sortValue: (person) => person.name,
      cell: (person) => (
        <>
          <span className="block truncate type-row-title">{person.name}</span>
          <span {...ROW_META}>{person.email}</span>
        </>
      ),
    },
    {
      id: "role",
      header: t("colRole"),
      sortValue: (person) => person.role,
      attribute: (person) => person.role,
      cell: (person) => t(SAMPLE_ROLE_LABELS[person.role]),
    },
    {
      id: "status",
      header: t("statusColumn"),
      attribute: (person) => person.confirmed,
      cell: (person) => <PersonStatus confirmed={person.confirmed} />,
    },
    {
      id: "joined",
      header: t("designSystemSampleJoined"),
      align: "right",
      sortValue: (person) => person.joined,
      cell: (person) => (
        <span className="tabular-nums">{joined.format(new Date(person.joined))}</span>
      ),
    },
  ];
}

export function useCopyAndDelete(
  setRows: Dispatch<SetStateAction<SamplePerson[]>>,
  remove: (ids: readonly string[]) => void,
): (person: SamplePerson) => RowAction[] {
  const { t } = useLocale();
  return (person) => [
    {
      id: "duplicate",
      label: t("duplicate"),
      icon: <CopyIcon aria-hidden="true" />,
      onSelect: () =>
        setRows((current) =>
          current.flatMap((row) =>
            row.id === person.id ? [row, { ...row, id: `${row.id}-${current.length}` }] : [row],
          ),
        ),
    },
    {
      id: "delete",
      label: t("deleteAction"),
      icon: <TrashIcon aria-hidden="true" />,
      destructive: true,
      onSelect: () => remove([person.id]),
    },
  ];
}
