import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Plus, ShieldCheck, Users } from "lucide-react";
import type { CurrencyDto, RoleDto, RoleInput } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Switch } from "@/ui/controls";
import { Alert, Badge, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { PermissionMatrix } from "./PermissionMatrix";

type Draft = RoleInput & { id?: string };

const blank = (): Draft => ({ nameAr: "", nameEn: "", descriptionAr: "", descriptionEn: "", active: true, permissions: [] });

export function useCurrencies() {
  return useQuery({ queryKey: ["currencies"], queryFn: () => api.get<CurrencyDto[]>("/currencies"), staleTime: 300_000 });
}

export function RolesPage() {
  const { t, f, pick } = useI18n();
  const { can } = useSession();
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.get<RoleDto[]>("/roles") });
  const listFilters = useMemo<Filter<NonNullable<typeof roles.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.nameAr} ${r.nameEn}` },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (r) => (r.active ? "yes" : "no") },
    ],
    [t],
  );
  const { list } = useClientList<NonNullable<typeof roles.data>[number]>({ rows: roles.data, filters: listFilters, loading: roles.isPending });
  const [draft, setDraft] = useState<Draft | null>(null);
  const canEdit = can("roles.manage");

  const open = (r: RoleDto) =>
    setDraft({
      id: r.id,
      nameAr: r.nameAr,
      nameEn: r.nameEn,
      descriptionAr: r.descriptionAr,
      descriptionEn: r.descriptionEn,
      active: r.active,
      permissions: r.permissions.map((p) => ({ ...p, key: p.key as RoleInput["permissions"][number]["key"] })),
    });

  // one row per role and permission, so who-can-do-what is easy to review
  const exportRows = () => [
    [t.roles.nameAr, t.roles.nameEn, t.roles.permissions, t.roles.limit, t.roles.scope, t.staff.title, t.exporting.active],
    ...(roles.data ?? []).flatMap((r) =>
      (r.permissions.length ? r.permissions : [null]).map((p) => [r.nameAr, r.nameEn, p ? p.key : "", p?.limit ?? null, p ? String(p.scope ?? "") : "", r.employeeCount, r.active ? t.exporting.yes : t.exporting.no]),
    ),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.roles.title}
        subtitle={t.roles.subtitle}
        actions={canEdit && <Button icon={<Plus className="size-4" />} onClick={() => setDraft(blank())}>{t.roles.add}</Button>}
      />
      <FilterBar list={list} />
      {roles.isPending ? (
        <Spinner />
      ) : roles.isError ? (
        <Alert>{t.errors.internal}</Alert>
      ) : roles.data.length === 0 ? (
        <EmptyState icon={<ShieldCheck className="size-6" />} title={t.app.none} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.rows.map((r) => (
            <button key={r.id} onClick={() => open(r)} className="text-start">
              <Card className="h-full p-5 transition hover:-translate-y-0.5 hover:border-brand hover:shadow-[var(--shadow-pop)]">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-ink">{pick(r)}</h3>
                  <div className="flex gap-1">
                    {r.template && <Badge tone="brand">{t.roles.template}</Badge>}
                    {!r.active && <Badge tone="warn">{t.app.inactive}</Badge>}
                  </div>
                </div>
                <p className="line-clamp-2 min-h-10 text-sm text-ink-2">{pick({ nameAr: r.descriptionAr, nameEn: r.descriptionEn })}</p>
                <div className="mt-4 flex items-center gap-4 text-xs text-ink-3">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="size-3.5" />
                    {f(t.roles.count, { n: r.permissions.length })}
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="size-3.5" />
                    {f(t.roles.employees, { n: r.employeeCount })}
                  </span>
                </div>
              </Card>
            </button>
          ))}
        </div>
      )}
      <Pager list={list} />
      {draft && <RoleEditor draft={draft} readOnly={!canEdit} onClose={() => setDraft(null)} onDuplicate={(d) => setDraft(d)} />}
    </>
  );
}

function RoleEditor({ draft, readOnly, onClose, onDuplicate }: { draft: Draft; readOnly: boolean; onClose(): void; onDuplicate(d: Draft): void }) {
  const { t, f } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const currencies = useCurrencies();
  const [d, setD] = useState<Draft>(draft);
  const base = currencies.data?.find((c) => c.isBase);

  const save = useMutation({
    mutationFn: () => {
      const { id, ...body } = d;
      return id ? api.put<RoleDto>(`/roles/${id}`, body) : api.post<RoleDto>("/roles", body);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["roles"] });
      await qc.invalidateQueries({ queryKey: ["me"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });

  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title={d.id ? t.roles.edit : t.roles.add}
      footer={
        !readOnly && (
          <>
            {d.id && (
              <Button
                variant="ghost"
                className="me-auto"
                icon={<Copy className="size-4" />}
                onClick={() =>
                  onDuplicate({
                    ...d,
                    id: undefined,
                    nameAr: f(t.roles.copyOf, { name: d.nameAr }),
                    nameEn: `Copy of ${d.nameEn}`,
                  })
                }
              >
                {t.roles.duplicate}
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              {t.app.cancel}
            </Button>
            <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!d.nameAr.trim() || !d.nameEn.trim()}>
              {t.app.save}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5">
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.roles.nameAr} error={err.field(save.error, "nameAr")}>
            {(p) => <Input {...p} value={d.nameAr} disabled={readOnly} onChange={(e) => setD({ ...d, nameAr: e.target.value })} dir="rtl" />}
          </Field>
          <Field label={t.roles.nameEn} error={err.field(save.error, "nameEn")}>
            {(p) => <Input {...p} value={d.nameEn} disabled={readOnly} onChange={(e) => setD({ ...d, nameEn: e.target.value })} dir="ltr" />}
          </Field>
          <Field label={t.roles.descriptionAr}>
            {(p) => <Input {...p} value={d.descriptionAr} disabled={readOnly} onChange={(e) => setD({ ...d, descriptionAr: e.target.value })} dir="rtl" />}
          </Field>
          <Field label={t.roles.descriptionEn}>
            {(p) => <Input {...p} value={d.descriptionEn} disabled={readOnly} onChange={(e) => setD({ ...d, descriptionEn: e.target.value })} dir="ltr" />}
          </Field>
        </div>
        <div>
          <Switch checked={d.active} disabled={readOnly} onChange={(active) => setD({ ...d, active })} label={t.app.active} />
          <p className="mt-1 text-xs text-ink-3">{t.roles.deactivateHint}</p>
        </div>
        <div>
          <h3 className="mb-3 font-semibold text-ink">
            {t.roles.permissions} <span className="text-sm font-normal text-ink-3">· {f(t.roles.count, { n: d.permissions.length })}</span>
          </h3>
          <PermissionMatrix
            value={d.permissions}
            disabled={readOnly}
            baseCurrency={base}
            onChange={(permissions) => setD({ ...d, permissions: permissions as Draft["permissions"] })}
          />
        </div>
      </div>
    </Sheet>
  );
}
