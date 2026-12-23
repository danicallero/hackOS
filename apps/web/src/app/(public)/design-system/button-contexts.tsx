"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/common/page-header";
import { PageRow, RowList } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useLocale } from "@/lib/i18n";
import { Preview } from "./doc-kit";
import { SAMPLE_PEOPLE } from "./samples";

/** A list page in small, so a button is seen where it works: beside a title, or in a row. */
export function PeoplePage({
  actions,
  rowAction,
}: {
  actions?: ReactNode;
  rowAction?: (name: string) => ReactNode;
}) {
  const { t } = useLocale();
  return (
    <Preview>
      <div className="w-full space-y-4">
        <PageHeader
          headingLevel={2}
          reserveNavigation={false}
          title={t("designSystemSamplePeople")}
          secondaryActions={actions}
          primaryAction={<Button>{t("designSystemSampleInvitePeople")}</Button>}
        />
        <RowList>
          {SAMPLE_PEOPLE.slice(0, 2).map(({ id, name }) => (
            <PageRow key={id} href={null} title={name} actions={rowAction?.(name)} />
          ))}
        </RowList>
      </div>
    </Preview>
  );
}

export function EditRow({ name }: { name: string }) {
  const { t } = useLocale();
  return (
    <IconButton label={`${t("edit")}: ${name}`} variant="ghost" size="icon-xs">
      <PencilSimpleIcon aria-hidden="true" />
    </IconButton>
  );
}
