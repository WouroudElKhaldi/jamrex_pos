import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, UsersRound } from "lucide-react";
import type { CustomerDto, CustomerInput } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { fetchAllPages, useMajor } from "@/ui/export";
import { Button, Field, Input, Select, Switch } from "@/ui/controls";
import { Alert, Badge, PageHeader, Sheet } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { useToast } from "@/ui/toast";
import { usePriceLists } from "@/lib/priceLists";

type Draft = Omit<CustomerInput, "creditLimit"> & { id?: string; limitText: string };

export const blankCustomer = (): Draft => ({ name: "", phone: "", address: "", taxNumber: "", notes: "", priceListId: null, active: true, limitText: "" });

/** The same screen serves the back office and the phone app; links stay inside whichever one is open. */
export const useCustomerBase = () => (useLocation().pathname.startsWith("/app") ? "/app/customers" : "/customers");

export function CustomersPage() {
  const { t } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const major = useMajor();
  const base = useCustomerBase();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft | null>(null);
  const filters = useMemo<Filter<CustomerDto>[]>(
    () => [
      { key: "q", label: t.customers.findPlaceholder, kind: "text" },
      { key: "owing", label: t.customers.onlyOwing, kind: "select", options: [{ value: "true", label: t.table.yes }] },
      { key: "balance", label: t.customers.owes, kind: "money" },
      { key: "address", label: t.customers.address, kind: "text" },
      { key: "active", label: t.cols.status, kind: "select", options: [{ value: "yes", label: t.app.active }, { value: "no", label: t.app.inactive }] },
    ],
    [t],
  );
  const { list, query } = useServerList<CustomerDto>({ key: "customers", path: "/customers", filters });

  const exportRows = async () => {
    const all = await fetchAllPages<CustomerDto>(`/customers?${query()}`);
    return [[t.customers.name, t.customers.phone, t.customers.address, t.customers.creditLimit, t.customers.owes], ...all.map((c) => [c.name, c.phone, c.address, major(c.creditLimit), major(c.balance)])];
  };

  const columns: Column<CustomerDto>[] = [
    { key: "name", header: t.customers.name, primary: true, cell: (c) => <span className="flex items-center gap-2 font-semibold text-ink">{c.name}{!c.active && <Badge tone="warn">{t.app.inactive}</Badge>}</span> },
    { key: "phone", header: t.customers.phone, cell: (c) => (c.phone ? <span dir="ltr">{c.phone}</span> : "—") },
    { key: "address", header: t.customers.address, cell: (c) => c.address || "—" },
    { key: "limit", header: t.customers.creditLimit, align: "end", cell: (c) => <span className="whitespace-nowrap tabular-nums">{money.format(c.creditLimit)}</span> },
    { key: "balance", header: t.customers.owes, align: "end", cell: (c) => <span className={cn("font-semibold whitespace-nowrap tabular-nums", c.balance > 0 ? "text-danger" : "text-ink-3")}>{money.format(c.balance)}</span> },
  ];

  return (
    <>
      <PageHeader
        exportRows={exportRows}
        title={t.customers.title}
        subtitle={t.customers.subtitle}
        actions={can("customers.edit") && <Button icon={<Plus className="size-4" />} onClick={() => setDraft(blankCustomer())}>{t.customers.add}</Button>}
      />
      <FilterBar list={list} />
      <DataTable list={list} columns={columns} rowKey={(c) => c.id} onRow={(c) => navigate(`${base}/${c.id}`)} emptyIcon={<UsersRound className="size-6" />} empty={t.customers.noneFound} />
      {draft && <CustomerEditor draft={draft} onClose={() => setDraft(null)} />}
    </>
  );
}

export function CustomerEditor({ draft, onClose }: { draft: Draft; onClose(): void }) {
  const { t, pick } = useI18n();
  const { can } = useSession();
  const err = useErrorText();
  const money = useMoney();
  const toast = useToast();
  const qc = useQueryClient();
  const lists = usePriceLists();
  const [d, setD] = useState<Draft>(draft);
  const creditLimit = d.limitText.trim() === "" ? 0 : money.parse(d.limitText);
  const save = useMutation({
    mutationFn: () => {
      const { id, limitText: _limit, ...body } = d;
      const input = { ...body, creditLimit };
      return id ? api.put<CustomerDto>(`/customers/${id}`, input) : api.post<CustomerDto>("/customers", input);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["customers"] });
      toast("ok", t.app.saved);
      onClose();
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={d.id ? t.customers.edit : t.customers.add}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t.app.cancel}</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!d.name.trim() || creditLimit === null}>{t.app.save}</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t.customers.name} error={err.field(save.error, "name")}>
          {(p) => <Input {...p} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} autoFocus />}
        </Field>
        <Field label={t.customers.phone} error={err.field(save.error, "phone")}>
          {(p) => <Input {...p} value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} dir="ltr" inputMode="tel" />}
        </Field>
        <Field label={t.customers.address} error={err.field(save.error, "address")}>
          {(p) => <Input {...p} value={d.address} onChange={(e) => setD({ ...d, address: e.target.value })} />}
        </Field>
        {can("customers.credit_limit") && (
          <Field label={t.customers.creditLimit} hint={t.customers.creditLimitHint} error={err.field(save.error, "creditLimit")}>
            {(p) => <Input {...p} value={d.limitText} onChange={(e) => setD({ ...d, limitText: e.target.value })} dir="ltr" inputMode="decimal" />}
          </Field>
        )}
        {lists.active.length > 1 && (
          <Field label={t.customers.priceList} hint={t.customers.priceListHint} error={err.field(save.error, "priceListId")}>
            {(p) => (
              <Select {...p} value={d.priceListId ?? ""} onChange={(e) => setD({ ...d, priceListId: e.target.value || null })}>
                {lists.active.map((l) => (
                  <option key={l.id} value={l.isRetail ? "" : l.id}>{pick(l)}</option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label={t.customers.notes} error={err.field(save.error, "notes")}>
          {(p) => <Input {...p} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />}
        </Field>
        <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label={t.app.active} />
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}
