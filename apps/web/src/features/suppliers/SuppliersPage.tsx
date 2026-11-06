import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Truck } from "lucide-react";
import type { SupplierDto, SupplierInput } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { fetchAllPages, useMajor } from "@/ui/export";
import { Button, Field, Input, Switch } from "@/ui/controls";
import { Alert, Badge, PageHeader, Sheet } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { useToast } from "@/ui/toast";

type Draft = SupplierInput & { id?: string };

const blankSupplier = (): Draft => ({ name: "", contact: "", phone: "", address: "", taxNumber: "", notes: "", email: "", paymentTermsDays: 0, active: true });

export function SuppliersPage() {
  const { t } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const major = useMajor();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft | null>(null);
  const filters = useMemo<Filter<SupplierDto>[]>(
    () => [
      { key: "q", label: t.suppliers.findPlaceholder, kind: "text" },
      { key: "owing", label: t.suppliers.onlyOwing, kind: "select", options: [{ value: "true", label: t.table.yes }] },
      { key: "balance", label: t.suppliers.weOwe, kind: "money" },
      { key: "address", label: t.suppliers.address, kind: "text" },
      { key: "active", label: t.cols.status, kind: "select", options: [{ value: "yes", label: t.app.active }, { value: "no", label: t.app.inactive }] },
    ],
    [t],
  );
  const { list, query } = useServerList<SupplierDto>({ key: "suppliers", path: "/suppliers", filters });

  const exportRows = async () => {
    const all = await fetchAllPages<SupplierDto>(`/suppliers?${query()}`);
    return [
      [t.suppliers.name, t.suppliers.contact, t.suppliers.phone, t.suppliers.address, t.suppliers.taxNumber, t.suppliers.weOwe],
      ...all.map((s) => [s.name, s.contact, s.phone, s.address, s.taxNumber, major(s.balance)]),
    ];
  };

  const columns: Column<SupplierDto>[] = [
    {
      key: "name",
      header: t.suppliers.name,
      primary: true,
      cell: (s) => (
        <>
          <span className="flex items-center gap-2 font-semibold text-ink">{s.name}{!s.active && <Badge tone="warn">{t.app.inactive}</Badge>}</span>
          {s.contact && <p className="text-xs font-normal text-ink-3">{s.contact}</p>}
        </>
      ),
    },
    { key: "phone", header: t.suppliers.phone, cell: (s) => (s.phone ? <span dir="ltr">{s.phone}</span> : "—") },
    { key: "address", header: t.suppliers.address, cell: (s) => s.address || "—" },
    { key: "balance", header: t.suppliers.weOwe, align: "end", cell: (s) => <span className={cn("font-semibold whitespace-nowrap tabular-nums", s.balance > 0 ? "text-danger" : "text-ink-3")}>{money.format(s.balance)}</span> },
  ];

  return (
    <>
      <PageHeader
        exportRows={exportRows}
        title={t.suppliers.title}
        subtitle={t.suppliers.subtitle}
        actions={can("suppliers.manage") && <Button icon={<Plus className="size-4" />} onClick={() => setDraft(blankSupplier())}>{t.suppliers.add}</Button>}
      />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(s) => s.id} onRow={(s) => navigate(`/suppliers/${s.id}`)} emptyIcon={<Truck className="size-6" />} empty={t.suppliers.noneFound} />
      {draft && <SupplierEditor draft={draft} onClose={() => setDraft(null)} />}
    </>
  );
}

export function SupplierEditor({ draft, onClose }: { draft: Draft; onClose(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(draft);
  const save = useMutation({
    mutationFn: () => {
      const { id, ...body } = d;
      return id ? api.put<SupplierDto>(`/suppliers/${id}`, body) : api.post<SupplierDto>("/suppliers", body);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["suppliers"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });
  const text = (key: "name" | "contact" | "phone" | "address" | "taxNumber" | "notes" | "email", label: string, extra: { dir?: "ltr"; inputMode?: "tel" | "email"; autoFocus?: boolean } = {}) => (
    <Field label={label} error={err.field(save.error, key)}>
      {(p) => <Input {...p} {...extra} value={d[key]} onChange={(e) => setD({ ...d, [key]: e.target.value })} />}
    </Field>
  );
  return (
    <Sheet
      open
      onClose={onClose}
      title={d.id ? t.suppliers.edit : t.suppliers.add}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!d.name.trim()}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {text("name", t.suppliers.name, { autoFocus: true })}
        {text("contact", `${t.suppliers.contact} (${t.app.optional})`)}
        {text("phone", t.suppliers.phone, { dir: "ltr", inputMode: "tel" })}
        {text("email", `${t.suppliers.email} (${t.app.optional})`, { dir: "ltr", inputMode: "email" })}
        {text("address", t.suppliers.address)}
        <Field label={t.suppliers.terms} hint={t.suppliers.termsHint} error={err.field(save.error, "paymentTermsDays")}>
          {(p) => <Input {...p} value={String(d.paymentTermsDays)} onChange={(e) => setD({ ...d, paymentTermsDays: Math.min(365, Number(e.target.value.replace(/\D/g, "")) || 0) })} inputMode="numeric" dir="ltr" />}
        </Field>
        {text("taxNumber", `${t.suppliers.taxNumber} (${t.app.optional})`, { dir: "ltr" })}
        {text("notes", t.suppliers.notes)}
        <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label={t.app.active} />
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}
