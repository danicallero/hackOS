"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useId, useState } from "react";
import { Modal } from "@/components/common/modal";
import { PageHeader } from "@/components/common/page-header";
import { PageRow, RowList } from "@/components/common/page-section";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";
import { designSystemHref } from "./samples";

export function ShortIndexSpecimen() {
  const { t } = useLocale();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [forms, setForms] = useState(() => [
    { name: t("participant"), published: true },
    { name: t("helpDeskRoleMentor"), published: true },
    { name: t("designSystemSampleVolunteer"), published: false },
  ]);
  return (
    <>
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title={t("designSystemSampleForms")}
        primaryAction={
          <Button onClick={() => setOpen(true)}>
            <PlusIcon aria-hidden="true" />
            {t("createForm")}
          </Button>
        }
      />
      <RowList>
        {forms.map((form) => (
          <PageRow
            key={form.name}
            href={designSystemHref("settings")}
            title={form.name}
            status={
              form.published ? (
                <span className="text-sm">{t("designSystemSamplePublished")}</span>
              ) : (
                <StatusBadge>{t("dataStatusDraft")}</StatusBadge>
              )
            }
          />
        ))}
      </RowList>
      <Modal
        size="sm"
        open={open}
        onOpenChange={setOpen}
        title={t("createForm")}
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <SubmitButton form={id}>{t("create")}</SubmitButton>
          </>
        }
      >
        <form
          noValidate
          id={id}
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const name = String(new FormData(event.currentTarget).get("name")).trim();
            if (name && !forms.some((form) => form.name === name))
              setForms([...forms, { name, published: false }]);
            setOpen(false);
          }}
        >
          <Label htmlFor={`${id}-name`}>{t("name")}</Label>
          <Input id={`${id}-name`} name="name" required />
        </form>
      </Modal>
    </>
  );
}
