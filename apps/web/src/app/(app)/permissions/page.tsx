"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { KeyIcon } from "@phosphor-icons/react/dist/csr/Key";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AccessDenied } from "@/components/common/access-denied";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { SubmitButton } from "@/components/common/submit-button";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { apiErrorText } from "@/lib/api-error-text";
import { type Translate, useLocale } from "@/lib/i18n";
import { rolesApi } from "@/lib/roles-api";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { RoleSummary } from "@/lib/types";
import { useUrlTab } from "@/lib/url-tab";
import { GrantRulesOverview } from "./grant-rules-overview";
import { permissionTemplateName } from "./helpers";
import { RoleList } from "./role-list";
import { useRoles } from "./use-roles";

// H8: the role hierarchy (T1s); each role opens its record at
// /permissions/[roleId]. Grant rules belong to their role; the Rules view
// lists them all read-only and opens each rule's role.

const createSchema = (t: Translate) =>
  z.object({
    name: z.string().min(1, t("required")).max(200),
    position: z
      .string()
      .min(1, t("required"))
      .refine((v) => Number.isInteger(Number(v)), t("required")),
    isVisible: z.boolean(),
    eventAccess: z.boolean(),
    templateKey: z.string(),
  });

type CreateValues = z.infer<ReturnType<typeof createSchema>>;

export default function PermissionsPage() {
  const canManage = useCan(CAPABILITIES.PERMISSIONS_MANAGE);
  const { t } = useLocale();

  if (!canManage) return <AccessDenied ask={t("noPermissionsAccessDesc")} />;

  return <PermissionsPageContent />;
}

function PermissionsPageContent() {
  const { t } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const data = useRoles();
  const { roles, templates, loading, loadError, load } = data;
  const [createOpen, setCreateOpen] = useState(false);
  const { tab, hrefFor } = useUrlTab({
    values: ["roles", "rules", "deleted"] as const,
    defaultValue: "roles",
  });
  const [deletedRoles, setDeletedRoles] = useState<RoleSummary[]>([]);
  const [trashLoading, setTrashLoading] = useState(false);
  const [restoringId, setRestoringId] = useState<number | null>(null);

  // Published `?role=` links open the role's record.
  const legacyRole = searchParams.get("role");
  useEffect(() => {
    if (!legacyRole || !Number.isFinite(Number(legacyRole))) return;
    const tab = searchParams.get("tab");
    router.replace(`/permissions/${legacyRole}${tab ? `?tab=${tab}` : ""}`);
  }, [legacyRole, searchParams, router]);

  const schema = createSchema(t);
  const form = useForm<CreateValues>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      position: "0",
      isVisible: true,
      eventAccess: false,
      templateKey: "",
    },
  });

  const loadTrash = useCallback(async () => {
    setTrashLoading(true);
    try {
      const all = await rolesApi.listWithDeleted();
      setDeletedRoles(all.filter((r) => r.deletedAt !== null));
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotLoadRoles")), t("announcementRolesLabel"));
    } finally {
      setTrashLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (tab === "deleted") void loadTrash();
  }, [tab, loadTrash]);

  async function restoreRole(roleId: number) {
    setRestoringId(roleId);
    try {
      await rolesApi.restore(roleId);
      toast.success(t("roleRestored"), { compactTitle: t("toastRestoreRole") });
      setDeletedRoles((prev) => prev.filter((r) => r.id !== roleId));
      await load();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotRestoreRole")), t("toastRestoreRole"));
    } finally {
      setRestoringId(null);
    }
  }

  async function onCreate(values: CreateValues) {
    const template = templates.find((tpl) => tpl.key === values.templateKey);
    try {
      const role = await data.create({
        name: values.name,
        position: Number(values.position),
        isVisible: values.isVisible,
        eventAccess: values.eventAccess,
        templateKey: template?.key,
      });
      toast.success(t("roleCreated"), { compactTitle: t("createRole") });
      setCreateOpen(false);
      form.reset();
      router.push(`/permissions/${role.id}`);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotCreateRole")), t("createRole"));
    }
  }

  const trashPanel = (
    <>
      {trashLoading ? (
        <SkeletonRegion>
          <SkeletonRows rows={3} trailing framed />
        </SkeletonRegion>
      ) : deletedRoles.length === 0 ? (
        <EmptyState art="shield" inline title={t("noDeletedRoles")} />
      ) : (
        <ul className="divide-border/60 divide-y border-y">
          {deletedRoles.map((r) => (
            <li key={r.id} className="flex min-h-12 items-center justify-between gap-3 pl-1">
              <span className="truncate type-label">{r.name}</span>
              <Button
                variant="outline"
                disabled={restoringId === r.id}
                onClick={() => restoreRole(r.id)}
                loading={restoringId === r.id}
              >
                <ArrowUUpLeftIcon aria-hidden="true" /> {t("restoreRole")}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );

  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("rolesTitle")}
        primaryAction={
          <Button onClick={() => setCreateOpen(true)}>
            <PlusIcon aria-hidden="true" /> {t("newRole")}
          </Button>
        }
        nav={
          <UnderlineNav
            label={t("rolesTitle")}
            items={(
              [
                ["roles", t("rolesTitle")],
                ["rules", t("grantRulesTitle")],
                ["deleted", t("deletedRolesView")],
              ] as const
            ).map(([value, label]) => ({ href: hrefFor(value), label, current: tab === value }))}
          />
        }
      />
      {tab === "rules" && <GrantRulesOverview />}
      {tab === "deleted" && trashPanel}
      {tab !== "roles" ? null : loadError ? (
        <ContextualError message={loadError} onRetry={() => void load()} />
      ) : loading ? (
        <SkeletonRegion>
          <SkeletonRows rows={5} meta trailing framed />
        </SkeletonRegion>
      ) : roles.length === 0 ? (
        <EmptyState
          art="people"
          title={t("noRolesYetTitle")}
          action={
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <PlusIcon aria-hidden="true" />
              {t("createRole")}
            </Button>
          }
        />
      ) : (
        <RoleList roles={roles} onReorder={data.reorder} />
      )}
      <SidePanelEditor
        open={createOpen}
        onOpenChange={setCreateOpen}
        icon={KeyIcon}
        title={t("newRole")}
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {t("cancel")}
            </Button>
            <SubmitButton form="create-role-form" pending={form.formState.isSubmitting}>
              {t("createRole")}
            </SubmitButton>
          </>
        }
      >
        <Form {...form}>
          <form
            id="create-role-form"
            onSubmit={form.handleSubmit(onCreate)}
            className="space-y-(--page-section-gap)"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("name")}</FormLabel>
                  <FormControl>
                    <Input placeholder={`${t("egPrefix")} Judges`} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="position"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t("positionLabel")}</FormLabel>
                  <FormControl>
                    <Input type="number" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="isVisible"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center gap-2 space-y-0">
                  <FormControl>
                    <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                  <FormLabel className="font-normal">{t("isVisibleLabel")}</FormLabel>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="eventAccess"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between gap-2 space-y-0">
                  <FormLabel className="font-normal">{t("roleEventAccessLabel")}</FormLabel>
                  <FormControl>
                    <Switch checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )}
            />
            {templates.length > 0 && (
              <FormField
                control={form.control}
                name="templateKey"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("permissionTemplate")}</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder={t("noneOptionLabel")} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="">{t("noneOptionLabel")}</SelectItem>
                        {templates.map((template) => (
                          <SelectItem key={template.key} value={template.key}>
                            {permissionTemplateName(template, t)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}
          </form>
        </Form>
      </SidePanelEditor>
    </PageLayout>
  );
}
