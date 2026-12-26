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
import { EmptyState } from "@/components/common/empty-state";
import { CheckboxRow } from "@/components/common/form-rows";
import { LoadFailure } from "@/components/common/load-failure";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { SubmitButton } from "@/components/common/submit-button";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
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
import { apiErrorText } from "@/lib/api-error-text";
import { roleSummary } from "@/lib/capability-presentation";
import { type Translate, useLocale } from "@/lib/i18n";
import { rolesApi } from "@/lib/roles-api";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { RoleSummary, RoleTemplate } from "@/lib/types";
import { useUrlTab } from "@/lib/url-tab";
import { GrantRulesOverview } from "./grant-rules-overview";
import { permissionTemplateName } from "./helpers";
import { RoleList } from "./role-list";
import { useRoles } from "./use-roles";

// H8: grant rules belong to their role; the Rules view here is read-only.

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
  const { tab, navItem } = useUrlTab({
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
        <EmptyState art="locked" inline title={t("noDeletedRoles")} />
      ) : (
        <ul className="divide-border divide-y border-y">
          {deletedRoles.map((r) => (
            <li key={r.id} className="list-row flex min-h-12 items-center justify-between gap-3">
              <span className="truncate type-label">{r.name}</span>
              <Button
                variant="outline"
                size="xs"
                disabled={restoringId === r.id}
                onClick={() => restoreRole(r.id)}
                loading={restoringId === r.id}
              >
                <ArrowUUpLeftIcon aria-hidden="true" /> {t("restoreRole")}
                <span className="sr-only"> {r.name}</span>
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
            <PlusIcon aria-hidden="true" /> {t("createRole")}
          </Button>
        }
        nav={
          <UnderlineNav
            label={t("rolesTitle")}
            items={[
              navItem("roles", t("rolesActiveView")),
              navItem("rules", t("grantRulesTitle")),
              navItem("deleted", t("deletedRolesView")),
            ]}
          />
        }
      />
      {tab === "rules" && <GrantRulesOverview />}
      {tab === "deleted" && trashPanel}
      {tab !== "roles" ? null : loadError ? (
        <LoadFailure title={t("couldNotLoadRoles")} error={loadError} onRetry={() => load()} />
      ) : loading ? (
        <SkeletonRegion>
          <SkeletonRows rows={5} meta trailing framed />
        </SkeletonRegion>
      ) : roles.length === 0 ? (
        <EmptyState
          art="contacts"
          title={t("noRolesYetTitle")}
          action={
            <Button type="button" variant="outline" onClick={() => setCreateOpen(true)}>
              <PlusIcon aria-hidden="true" />
              {t("createRole")}
            </Button>
          }
        />
      ) : (
        <RoleList roles={roles} users={data.users} onReorder={data.reorder} />
      )}
      <SidePanelEditor
        open={createOpen}
        pending={form.formState.isSubmitting}
        dirty={form.formState.isDirty}
        onOpenChange={setCreateOpen}
        icon={KeyIcon}
        title={t("createRole")}
        footer={
          <SubmitButton form="create-role-form" pending={form.formState.isSubmitting}>
            {t("createRole")}
          </SubmitButton>
        }
      >
        <Form {...form}>
          <form
            noValidate
            id="create-role-form"
            onSubmit={form.handleSubmit(onCreate)}
            className="space-y-(--space-within-section)"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel required>{t("name")}</FormLabel>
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
                  <FormLabel required>{t("positionLabel")}</FormLabel>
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
                <CheckboxRow
                  label={t("isVisibleLabel")}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              )}
            />
            <FormField
              control={form.control}
              name="eventAccess"
              render={({ field }) => (
                <CheckboxRow
                  label={t("roleEventAccessLabel")}
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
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
                    <TemplateSummary template={templates.find((tpl) => tpl.key === field.value)} />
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

function TemplateSummary({ template }: { template: RoleTemplate | undefined }) {
  const { t } = useLocale();
  if (!template) return null;
  const granted = template.capabilities.map((capability) => ({
    capability,
    state: "allow" as const,
  }));
  return <FormDescription>{roleSummary(granted, t)}</FormDescription>;
}
