import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Route, Truck } from "lucide-react";
import type { TripDto, VanDto, VanInput } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Switch } from "@/ui/controls";
import { Alert, Badge, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { useToast } from "@/ui/toast";

type Draft = VanInput & { id?: string };

/** The branch's vans (vans.manage edits them) and recent trips with their paths (vans.view_map). */
export function VansPage() {
  const { t, f, dateTime } = useI18n();
  const { me, can } = useSession();
  const vans = useQuery({ queryKey: ["vans", "list", me.branchId], queryFn: () => api.get<VanDto[]>("/vans") });
  const vanListFilters = useMemo<Filter<NonNullable<typeof vans.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.name} ${r.plate}` },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (r) => (r.active ? "yes" : "no") },
    ],
    [t],
  );
  const { list: vanList } = useClientList<NonNullable<typeof vans.data>[number]>({ rows: vans.data, filters: vanListFilters, loading: vans.isPending });
  const canMap = can("vans.view_map");
  const trips = useQuery({ queryKey: ["vans", "trips", me.branchId], queryFn: () => api.get<TripDto[]>("/vans/trips?limit=100"), enabled: canMap });
  const tripListFilters = useMemo<Filter<NonNullable<typeof trips.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.vanName} ${r.employeeName} ${r.destination}` },
      { key: "van", label: t.vans.van, kind: "select", get: (r) => r.vanName },
      { key: "driver", label: t.vans.driver, kind: "select", get: (r) => r.employeeName },
      { key: "started", label: t.vans.started, kind: "date", params: ["startedFrom", "startedTo"], get: (r) => r.startedAt },
    ],
    [t],
  );
  const { list: tripList } = useClientList<NonNullable<typeof trips.data>[number]>({ rows: trips.data, filters: tripListFilters, loading: trips.isPending });
  const [draft, setDraft] = useState<Draft | null>(null);
  const canEdit = can("vans.manage");
  const exportRows = () => [
    [t.vans.van, t.vans.driver, t.vans.destination, t.vans.started, t.vans.ended],
    ...(trips.data ?? []).map((x) => [x.vanName, x.employeeName, x.destination, dateTime(x.startedAt), x.endedAt ? dateTime(x.endedAt) : t.vans.stillOpen]),
  ];

  return (
    <>
      <PageHeader
        title={t.vans.title}
        subtitle={t.vans.subtitle}
        exportRows={canMap ? exportRows : undefined}
        actions={canEdit && <Button icon={<Plus className="size-4" />} onClick={() => setDraft({ name: "", plate: "", active: true })}>{t.vans.add}</Button>}
      />
      <FilterBar list={vanList} />
      {vans.isPending ? (
        <Spinner />
      ) : !vans.data?.length ? (
        <EmptyState icon={<Truck className="size-6" />} title={t.vans.noVans} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {vanList.rows.map((v) => (
            <button key={v.id} className="text-start disabled:cursor-default" disabled={!canEdit} onClick={() => setDraft({ id: v.id, name: v.name, plate: v.plate, active: v.active })}>
              <Card className="flex items-start gap-4 p-5 transition hover:border-brand">
                <div className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand">
                  <Truck className="size-5" />
                </div>
                <div className="flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                    <bdi>{v.name}</bdi>
                    {v.openTripId && <Badge tone="ok">{t.vans.onTrip}</Badge>}
                    {!v.active && <Badge tone="warn">{t.app.inactive}</Badge>}
                  </p>
                  {v.plate && <p className="mt-1 text-sm text-ink-2" dir="ltr">{v.plate}</p>}
                </div>
              </Card>
            </button>
          ))}
        </div>
      )}
      <Pager list={vanList} />

      {canMap && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold text-ink">{t.vans.history}</h2>
          <p className="mb-4 text-sm text-ink-2">{t.vans.historySubtitle}</p>
          <FilterBar list={tripList} />
          {trips.isPending ? (
            <Spinner />
          ) : !trips.data?.length ? (
            <EmptyState icon={<Route className="size-6" />} title={t.app.none} />
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-line text-ink-3">
                  <tr className="text-start">
                    <th className="px-4 py-3 text-start font-medium">{t.vans.van}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.vans.driver}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.vans.destination}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.vans.started}</th>
                    <th className="px-4 py-3 text-start font-medium">{t.vans.ended}</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {tripList.rows.map((x) => (
                    <tr key={x.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-3 font-medium text-ink"><bdi>{x.vanName}</bdi></td>
                      <td className="px-4 py-3 text-ink-2"><bdi>{x.employeeName}</bdi></td>
                      <td className="px-4 py-3 text-ink-2"><bdi>{x.destination || "—"}</bdi></td>
                      <td className="px-4 py-3 text-ink-2">{dateTime(x.startedAt)}</td>
                      <td className="px-4 py-3 text-ink-2">
                        {x.endedAt ? dateTime(x.endedAt) : <Badge tone="ok">{t.vans.stillOpen}</Badge>}
                        {x.endedByName && x.endedByName !== x.employeeName && <p className="text-xs text-ink-3">{f(t.vans.endedBy, { name: x.endedByName })}</p>}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <Link to={`/vans/trips/${x.id}`} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                          <Route className="size-4" />
                          {t.vans.showPath}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          <Pager list={tripList} />
        </section>
      )}
      {draft && <VanEditor draft={draft} onClose={() => setDraft(null)} />}
    </>
  );
}

function VanEditor({ draft, onClose }: { draft: Draft; onClose(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(draft);
  const save = useMutation({
    mutationFn: () => {
      const input: VanInput = { name: d.name, plate: d.plate, active: d.active };
      return d.id ? api.put<VanDto>(`/vans/${d.id}`, input) : api.post<VanDto>("/vans", input);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["vans"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={d.id ? t.vans.edit : t.vans.add}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!d.name.trim()}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t.vans.name} error={err.field(save.error, "name")}>
          {(p) => <Input {...p} value={d.name} maxLength={60} placeholder={t.vans.namePlaceholder} onChange={(e) => setD({ ...d, name: e.target.value })} autoFocus />}
        </Field>
        <Field label={`${t.vans.plate} (${t.app.optional})`} error={err.field(save.error, "plate")}>
          {(p) => <Input {...p} value={d.plate} maxLength={20} dir="ltr" onChange={(e) => setD({ ...d, plate: e.target.value })} />}
        </Field>
        {d.id && (
          <div className="flex flex-col gap-1">
            <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label={t.app.active} />
            <p className="text-xs text-ink-3">{t.vans.deactivateHint}</p>
          </div>
        )}
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}
