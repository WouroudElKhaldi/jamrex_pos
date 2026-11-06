import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Car, MapPin, Plus, Store, Warehouse } from "lucide-react";
import type { EmployeeDto, LocationDto, LocationInput } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select, Switch } from "@/ui/controls";
import { Alert, Badge, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { locationsQuery } from "../inventory/shared";

const KIND_ICON = { BACKROOM: Warehouse, FLOOR: Store, VAN: Car, OTHER: MapPin } as const;
type Draft = LocationInput & { id?: string };

/** The places stock sits in, for the branch being worked in. Editing needs branches.manage. */
export function LocationsPage() {
  const { t, pick } = useI18n();
  const { me, can } = useSession();
  const locations = useQuery(locationsQuery(me.branchId));
  const listFilters = useMemo<Filter<NonNullable<typeof locations.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.nameAr} ${r.nameEn}` },
      { key: "kind", label: t.finance.kind, kind: "select", get: (r) => r.kind },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (r) => (r.active ? "yes" : "no") },
    ],
    [t],
  );
  const { list } = useClientList<NonNullable<typeof locations.data>[number]>({ rows: locations.data, filters: listFilters, loading: locations.isPending });
  const [draft, setDraft] = useState<Draft | null>(null);
  const canEdit = can("branches.manage");
  const exportRows = () => [
    [t.settings.nameAr, t.settings.nameEn, t.exporting.status, t.exporting.active],
    ...(locations.data ?? []).map((l) => [l.nameAr, l.nameEn, t.morePages.kinds[l.kind], l.active ? t.exporting.yes : t.exporting.no]),
  ];

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.morePages.locationsTitle}
        subtitle={t.morePages.locationsSubtitle}
        actions={
          canEdit && (
            <Button icon={<Plus className="size-4" />} onClick={() => setDraft({ kind: "BACKROOM", nameAr: "", nameEn: "", isSalesDefault: false, employeeId: null, active: true })}>
              {t.morePages.addLocation}
            </Button>
          )
        }
      />
      <FilterBar list={list} />
      {locations.isPending ? (
        <Spinner />
      ) : !locations.data?.length ? (
        <EmptyState icon={<MapPin className="size-6" />} title={t.morePages.addLocation} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {list.rows.map((l) => {
            const Icon = KIND_ICON[l.kind];
            return (
              <button key={l.id} className="text-start disabled:cursor-default" disabled={!canEdit} onClick={() => setDraft({ ...l })}>
                <Card className="flex items-start gap-4 p-5 transition hover:border-brand">
                  <div className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand">
                    <Icon className="size-5" />
                  </div>
                  <div className="flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                      {pick(l)}
                      {l.isSalesDefault && <Badge tone="brand">{t.morePages.salesDefault}</Badge>}
                      {!l.active && <Badge tone="warn">{t.app.inactive}</Badge>}
                    </p>
                    <p className="mt-1 text-sm text-ink-2">{t.morePages.kinds[l.kind]}</p>
                  </div>
                </Card>
              </button>
            );
          })}
        </div>
      )}
      <Pager list={list} />
      {draft && me.branchId && <LocationEditor branchId={me.branchId} draft={draft} onClose={() => setDraft(null)} />}
    </>
  );
}

function LocationEditor({ branchId, draft, onClose }: { branchId: string; draft: Draft; onClose(): void }) {
  const { t } = useI18n();
  const { can } = useSession();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(draft);
  const staff = useQuery({ queryKey: ["employees"], queryFn: () => api.get<EmployeeDto[]>("/employees"), enabled: d.kind === "VAN" && can("staff.view") });
  const save = useMutation({
    mutationFn: () => {
      const { id, ...body } = d;
      const input: LocationInput = { kind: body.kind, nameAr: body.nameAr, nameEn: body.nameEn, isSalesDefault: body.isSalesDefault, employeeId: body.kind === "VAN" ? body.employeeId : null, active: body.active };
      return id ? api.put<LocationDto>(`/branches/${branchId}/locations/${id}`, input) : api.post<LocationDto>(`/branches/${branchId}/locations`, input);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["locations"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={d.id ? t.morePages.editLocation : t.morePages.addLocation}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!d.nameAr.trim() || !d.nameEn.trim()}>
            {t.app.save}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t.morePages.kind} error={err.field(save.error, "kind")}>
          {(p) => (
            <Select {...p} value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as LocationInput["kind"] })}>
              {(["BACKROOM", "FLOOR", "VAN", "OTHER"] as const).map((k) => (
                <option key={k} value={k}>{t.morePages.kinds[k]}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t.settings.nameAr} error={err.field(save.error, "nameAr")}>
          {(p) => <Input {...p} value={d.nameAr} onChange={(e) => setD({ ...d, nameAr: e.target.value })} dir="rtl" autoFocus />}
        </Field>
        <Field label={t.settings.nameEn} error={err.field(save.error, "nameEn")}>
          {(p) => <Input {...p} value={d.nameEn} onChange={(e) => setD({ ...d, nameEn: e.target.value })} dir="ltr" />}
        </Field>
        {d.kind === "VAN" && can("staff.view") && (
          <Field label={t.morePages.vanRep} hint={t.morePages.vanRepHint} error={err.field(save.error, "employeeId")}>
            {(p) => (
              <Select {...p} value={d.employeeId ?? ""} onChange={(e) => setD({ ...d, employeeId: e.target.value || null })}>
                <option value="">{t.app.none}</option>
                {(staff.data ?? []).filter((s) => s.active).map((s) => (
                  <option key={s.id} value={s.id}>{s.displayName}</option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <div className="flex flex-col gap-1">
          <Switch checked={d.isSalesDefault} onChange={(isSalesDefault) => setD({ ...d, isSalesDefault })} label={t.morePages.salesDefault} disabled={draft.isSalesDefault} />
          <p className="text-xs text-ink-3">{t.morePages.salesDefaultHint}</p>
        </div>
        <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label={t.app.active} disabled={d.isSalesDefault} />
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}
