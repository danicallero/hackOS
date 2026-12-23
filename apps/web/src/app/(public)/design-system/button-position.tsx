"use client";

import type { ComponentProps, ReactNode } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { MoreMenu } from "@/components/common/more-menu";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { EditRow } from "./button-contexts";
import { Field } from "./doc-field";
import type { Guideline } from "./doc-kit";
import { SAMPLE_PEOPLE } from "./samples";

function Act({
  label,
  ...look
}: { label: MessageKey } & Pick<ComponentProps<typeof Button>, "variant" | "className">) {
  const { t } = useLocale();
  return (
    <Button {...look} type="button">
      {t(label)}
    </Button>
  );
}

function Frame({
  title,
  className,
  children,
}: {
  title?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "w-full min-w-0 space-y-4 rounded-surface border p-(--inset-surface)",
        className,
      )}
    >
      {title && <p className="type-subheading">{title}</p>}
      {children}
    </div>
  );
}

function SampleField({ label }: { label: MessageKey }) {
  const { t } = useLocale();
  return <Field label={t(label)}>{(field) => <Input {...field} />}</Field>;
}

function PageForm({ right }: { right?: boolean }) {
  const { t } = useLocale();
  const save = <Act label="saveChanges" />;
  const cancel = <Act label="cancel" variant="outline" />;
  return (
    <div className="w-full space-y-4">
      <p className="type-section-title border-b pb-2">{t("eventSettings")}</p>
      <SampleField label="name" />
      <SampleField label="descriptionLabel" />
      <SampleField label="email" />
      <ActionGroup className={right ? "justify-end" : undefined}>
        {right ? cancel : save}
        {right ? save : cancel}
      </ActionGroup>
    </div>
  );
}

function DialogLayout({ inside }: { inside?: boolean }) {
  const { t } = useLocale();
  const save = <Act label="saveChanges" />;
  const cancel = <Act label="cancel" variant="outline" />;
  return (
    <Frame title={t("edit")} className="shadow-lg">
      <SampleField label="name" />
      <ActionGroup className="justify-end">
        {inside ? save : cancel}
        {inside ? cancel : save}
      </ActionGroup>
    </Frame>
  );
}

function Step({ swapped }: { swapped?: boolean }) {
  const back = <Act label="back" variant="outline" />;
  const next = <Act label="continue" />;
  return (
    <Frame>
      <Progress size="thin" value={50} aria-label="1 / 2" />
      <SampleField label="name" />
      <ActionGroup className="justify-end">
        {swapped ? next : back}
        {swapped ? back : next}
      </ActionGroup>
    </Frame>
  );
}

function Cards({ loud }: { loud?: boolean }) {
  return ["Open Campus", "Acme Labs"].map((name) => (
    <Frame key={name} title={name}>
      <ActionGroup>
        <Act label="edit" variant={loud ? "default" : "outline"} />
      </ActionGroup>
    </Frame>
  ));
}

function AccountCard({ small }: { small?: boolean }) {
  const { t } = useLocale();
  return (
    <Frame title={t("signIn")} className="mx-auto max-w-xs">
      <SampleField label="email" />
      <ActionGroup className="justify-end">
        <Act label="continue" className={small ? undefined : "w-full"} />
      </ActionGroup>
    </Frame>
  );
}

function RestMenu({ label, row }: { label?: string; row?: boolean }) {
  const { t } = useLocale();
  return (
    <MoreMenu label={label} {...(row ? { variant: "ghost", size: "icon-xs" } : {})}>
      <DropdownMenuItem>{t("designSystemSampleCopyLink")}</DropdownMenuItem>
      <DropdownMenuItem variant="destructive">{t("deleteAction")}</DropdownMenuItem>
    </MoreMenu>
  );
}

function Rows({ heavy }: { heavy?: boolean }) {
  const { t } = useLocale();
  return (
    <ul className="w-full divide-y">
      {SAMPLE_PEOPLE.slice(0, 3).map(({ id, name }) => (
        <li key={id} className="flex flex-wrap items-center gap-2 py-1.5">
          <span className="min-w-0 flex-1">{name}</span>
          {heavy ? (
            <>
              <Act label="edit" variant="outline" />
              <Act label="deleteAction" variant="outline" />
            </>
          ) : (
            <>
              <EditRow name={name} />
              <RestMenu row label={`${t("moreActions")}: ${name}`} />
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function Header({ everything }: { everything?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      <p className="type-section-title">{t("designSystemSamplePeople")}</p>
      <ActionGroup>
        {everything ? (
          <>
            <Act label="designSystemSampleCopyLink" variant="outline" />
            <Act label="deleteAction" variant="outline" />
            <Act label="export" variant="outline" />
          </>
        ) : (
          <>
            <RestMenu />
            <Act label="export" variant="outline" />
          </>
        )}
        <Act label="designSystemSampleInvitePeople" />
      </ActionGroup>
    </div>
  );
}

export const BUTTON_POSITION: readonly Guideline[] = [
  {
    rule: "dsPositionPage",
    why: "dsPositionPageWhy",
    do: { text: "dsPositionPageDo", demo: <PageForm /> },
    dont: { text: "dsPositionPageDont", demo: <PageForm right /> },
  },
  {
    rule: "dsPositionDialog",
    why: "dsPositionDialogWhy",
    do: { text: "dsPositionDialogDo", demo: <DialogLayout /> },
    dont: { text: "dsPositionDialogDont", demo: <DialogLayout inside /> },
  },
  {
    rule: "dsPositionStep",
    why: "dsPositionStepWhy",
    do: { text: "dsPositionStepDo", demo: <Step /> },
    dont: { text: "dsPositionStepDont", demo: <Step swapped /> },
  },
  {
    rule: "dsPositionAccount",
    why: "dsPositionAccountWhy",
    do: { text: "dsPositionAccountDo", demo: <AccountCard /> },
    dont: { text: "dsPositionAccountDont", demo: <AccountCard small /> },
  },
  {
    rule: "dsPositionCard",
    why: "dsPositionCardWhy",
    do: { text: "dsPositionCardDo", demo: <Cards /> },
    dont: { text: "dsPositionCardDont", demo: <Cards loud /> },
  },
  {
    rule: "dsPositionRow",
    why: "dsPositionRowWhy",
    do: { text: "dsPositionRowDo", demo: <Rows /> },
    dont: { text: "dsPositionRowDont", demo: <Rows heavy /> },
  },
  {
    rule: "dsPositionMany",
    why: "dsPositionManyWhy",
    do: { text: "dsPositionManyDo", demo: <Header /> },
    dont: { text: "dsPositionManyDont", demo: <Header everything /> },
  },
];
