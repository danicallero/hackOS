"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { PageHeader } from "@/components/common/page-header";
import { PageInstructions } from "@/components/common/page-instructions";
import { PageLayout } from "@/components/common/page-layout";
import { Spinner } from "@/components/common/spinner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type I18nText, useLocale } from "@/lib/i18n";
import { useCan, useMe } from "@/lib/session";
import { subscribeViewedEdition } from "@/lib/viewed-edition";

type Location = "totebag" | "stand";
type Company = { id: number; name: string };
type Item = {
  id: number;
  enterpriseId: number;
  location: Location;
  item: string;
  observations: string;
};
type Data = { enterprises: Company[]; items: Item[] };
type Draft = {
  enterpriseId: string;
  location: Location;
  item: string;
  observations: string;
  id?: number;
};

export default function SponsorMerchPage() {
  const { t } = useLocale();
  const me = useMe();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const canView = canManage || Boolean(me?.isSponsorRep);
  const [data, setData] = useState<Data | null>(null);
  const [instructions, setInstructions] = useState<I18nText | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [filter, setFilter] = useState("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [pending, setPending] = useState(false);
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    setLoadError(null);
    try {
      const [next, content] = await Promise.all([
        api.get<Data>("/api/sponsor-merch"),
        api.get<{ body: I18nText }>("/api/sponsor-merch/instructions"),
      ]);
      if (version !== loadVersion.current) return;
      setData(next);
      setInstructions(content.body);
    } catch (error) {
      if (version === loadVersion.current) setLoadError(error);
    }
  }, []);
  useEffect(() => {
    if (canView) void load();
  }, [canView, load]);
  useEffect(
    () =>
      subscribeViewedEdition(() => {
        setData(null);
        setInstructions(null);
        setDraft(null);
        setDeleting(null);
        if (canView) void load();
      }),
    [canView, load],
  );
  if (!canView) return <AccessDenied ask={t("sponsorMerch")} />;
  if (loadError)
    return (
      <ContextualError
        message={apiErrorText(loadError, t, t("merchLoadError"))}
        onRetry={
          !(loadError instanceof ApiError) || loadError.status === 429 || loadError.status >= 500
            ? load
            : undefined
        }
      />
    );
  if (!data || !instructions) return <Spinner className="size-5" />;
  const companies = data.enterprises;
  const rows = data.items.filter((row) => filter === "all" || row.location === filter);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    setPending(true);
    setActionError(null);
    const path = `/api/enterprises/${draft.enterpriseId}/merch`;
    const body = { location: draft.location, item: draft.item, observations: draft.observations };
    try {
      if (draft.id) await api.put(`${path}/${draft.id}`, body);
      else await api.post(path, body);
      await load();
      setDraft(null);
    } catch (error) {
      setActionError(error);
    } finally {
      setPending(false);
    }
  }
  async function remove() {
    if (!deleting) return;
    setPending(true);
    setActionError(null);
    try {
      await api.delete(`/api/enterprises/${deleting.enterpriseId}/merch/${deleting.id}`);
      await load();
      setDeleting(null);
    } catch (error) {
      setActionError(error);
    } finally {
      setPending(false);
    }
  }
  function rowActions(row: Item) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          aria-label={t("merchEditNamed", { item: row.item })}
          onClick={() => {
            setActionError(null);
            setDraft({ ...row, enterpriseId: String(row.enterpriseId) });
          }}
        >
          {t("edit")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-label={t("merchDeleteNamed", { item: row.item })}
          onClick={() => {
            setActionError(null);
            setDeleting(row);
          }}
        >
          {t("merchDelete")}
        </Button>
      </div>
    );
  }
  return (
    <PageLayout width="workspace">
      <PageHeader
        title={t("sponsorMerch")}
        primaryAction={
          <Button
            disabled={!companies.length}
            onClick={() => {
              setActionError(null);
              setDraft({
                enterpriseId: String(companies[0]?.id ?? ""),
                location: "totebag",
                item: "",
                observations: "",
              });
            }}
          >
            {t("merchAdd")}
          </Button>
        }
      />
      <PageInstructions
        title={t("merchInstructions")}
        saveError={t("merchSaveError")}
        body={instructions}
        canEdit={canManage}
        onSave={async (body) => {
          const result = await api.put<{ body: I18nText }>("/api/sponsor-merch/instructions", {
            body,
          });
          setInstructions(result.body);
        }}
      />
      <div className="max-w-64">
        <Label htmlFor="merch-filter">{t("merchLocation")}</Label>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger id="merch-filter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("merchAllLocations")}</SelectItem>
            <SelectItem value="totebag">{t("merchTotebag")}</SelectItem>
            <SelectItem value="stand">{t("merchStand")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {rows.length === 0 ? (
        <div className="space-y-2">
          <p className="text-muted-foreground">
            {t(filter === "all" ? "merchEmpty" : "noResultsLabel")}
          </p>
          {filter !== "all" && (
            <Button variant="outline" onClick={() => setFilter("all")}>
              {t("clearFilters")}
            </Button>
          )}
        </div>
      ) : (
        <>
          <ul className="divide-y md:hidden">
            {rows.map((row) => (
              <li key={row.id} className="space-y-3 py-4">
                <h2 className="font-medium break-words">{row.item}</h2>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">{t("merchCompany")}</dt>
                  <dd className="break-words">
                    {companies.find((c) => c.id === row.enterpriseId)?.name}
                  </dd>
                  <dt className="text-muted-foreground">{t("merchLocation")}</dt>
                  <dd>{t(row.location === "stand" ? "merchStand" : "merchTotebag")}</dd>
                  {row.observations && (
                    <>
                      <dt className="text-muted-foreground">{t("merchObservations")}</dt>
                      <dd className="whitespace-pre-wrap break-words">{row.observations}</dd>
                    </>
                  )}
                </dl>
                {rowActions(row)}
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("merchCompany")}</TableHead>
                  <TableHead>{t("merchLocation")}</TableHead>
                  <TableHead>{t("merchItem")}</TableHead>
                  <TableHead>{t("merchObservations")}</TableHead>
                  <TableHead className="w-56">
                    <span className="sr-only">{t("edit")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-normal break-words">
                      {companies.find((c) => c.id === row.enterpriseId)?.name}
                    </TableCell>
                    <TableCell>
                      {t(row.location === "stand" ? "merchStand" : "merchTotebag")}
                    </TableCell>
                    <TableCell className="whitespace-normal break-words">{row.item}</TableCell>
                    <TableCell className="whitespace-pre-wrap break-words">
                      {row.observations}
                    </TableCell>
                    <TableCell>{rowActions(row)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
      <Dialog
        open={draft !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setDraft(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(draft?.id ? "merchEdit" : "merchAdd")}</DialogTitle>
          </DialogHeader>
          {draft && (
            <form onSubmit={save} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="merch-company">{t("merchCompany")}</Label>
                <Select
                  value={draft.enterpriseId}
                  disabled={Boolean(draft.id)}
                  onValueChange={(enterpriseId) => setDraft({ ...draft, enterpriseId })}
                >
                  <SelectTrigger id="merch-company">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {companies.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="merch-location">{t("merchLocation")}</Label>
                <Select
                  value={draft.location}
                  onValueChange={(location: Location) => setDraft({ ...draft, location })}
                >
                  <SelectTrigger id="merch-location">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="totebag">{t("merchTotebag")}</SelectItem>
                    <SelectItem value="stand">{t("merchStand")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="merch-item">{t("merchItem")}</Label>
                <Input
                  id="merch-item"
                  required
                  maxLength={500}
                  value={draft.item}
                  onChange={(e) => setDraft({ ...draft, item: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="merch-observations">{t("merchObservations")}</Label>
                <Textarea
                  id="merch-observations"
                  maxLength={5000}
                  value={draft.observations}
                  onChange={(e) => setDraft({ ...draft, observations: e.target.value })}
                />
              </div>
              {actionError ? (
                <ContextualError message={apiErrorText(actionError, t, t("merchSaveError"))} />
              ) : null}
              <DialogFooter>
                <Button type="submit" loading={pending}>
                  {t("save")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <AlertModal
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("merchDeleteConfirm")}
        description={t("merchDeleteDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("merchDelete")}
        destructive
        pending={pending}
        onConfirm={remove}
      >
        {actionError ? (
          <ContextualError message={apiErrorText(actionError, t, t("merchDeleteError"))} />
        ) : null}
      </AlertModal>
    </PageLayout>
  );
}
