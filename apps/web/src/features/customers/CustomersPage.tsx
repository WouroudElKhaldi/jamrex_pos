import { useDeferredValue, useState } from "react";
import { Link, useLocation } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, UsersRound } from "lucide-react";
import type { CustomerDto, CustomerInput, Page } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useMoney } from "@/lib/money";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { fetchAllPages, useMajor } from "@/ui/export";
import { Button, Field, Input, Switch } from "@/ui/controls";
import { Alert, Badge, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";

type Draft = Omit<CustomerInput, "creditLimit"> & { id?: string; limitText: string };

export const blankCustomer = (): Draft => ({ name: "", phone: "", address: "", taxNumber: "", notes: "", active: true, limitText: "" });

/** The same screen serves the back office and the phone app; links stay inside whichever one is open. */
export const useCustomerBase = () => (useLocation().pathname.startsWith("/app") ? "/app/customers" : "/customers");

export function CustomersPage() {
  const { t } = useI18n();
  const { can } = useSession();
  const money = useMoney();
  const major = useMajor();
  const base = useCustomerBase();
  const [text, setText] = useState("");
  const [owing, setOwing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const q = useDeferredValue(text.trim());
  const query = `owing=${owing}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  const list = useQuery({ queryKey: ["customers", "list", query], queryFn: () => api.get<Page<CustomerDto>>(`/customers?limit=100&${query}`) });

  const exportRows = async () => {
    const all = await fetchAllPages<CustomerDto>(`/customers?${query}`);
    return [[t.customers.name, t.customers.phone, t.customers.address, t.customers.creditLimit, t.customers.owes], ...all.map((c) => [c.name, c.phone, c.address, major(c.creditLimit), major(c.balance)])];
  };

  return (
    <>
      <PageHeader
        exportRows={exportRows}
        title={t.customers.title}
        subtitle={t.customers.subtitle}
        actions={can("customers.edit") && <Button icon={<Plus className="size-4" />} onClick={() => setDraft(blankCustomer())}>{t.customers.add}</Button>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t.customers.findPlaceholder} className="ps-9" aria-label={t.customers.findPlaceholder} />
        </div>
        <Switch checked={owing} onChange={setOwing} label={t.customers.onlyOwing} />
      </div>
      {list.isPending ? (
        <Spinner />
      ) : !list.data?.items.length ? (
        <EmptyState icon={<UsersRound className="size-6" />} title={t.customers.noneFound} />
      ) : (
        <Card className="divide-y divide-line">
          {list.data.items.map((c) => (
            <Link key={c.id} to={`${base}/${c.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-2">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate font-semibold text-ink">
                  {c.name}
                  {!c.active && <Badge tone="warn">{t.app.inactive}</Badge>}
                </p>
                {c.phone && <p className="text-sm text-ink-3" dir="ltr">{c.phone}</p>}
              </div>
              <p className={cn("shrink-0 font-semibold tabular-nums", c.balance > 0 ? "text-danger" : "text-ink-3")}>{money.format(c.balance)}</p>
            </Link>
          ))}
        </Card>
      )}
      {draft && <CustomerEditor draft={draft} onClose={() => setDraft(null)} />}
    </>
  );
}

export function CustomerEditor({ draft, onClose }: { draft: Draft; onClose(): void }) {
  const { t } = useI18n();
  const { can } = useSession();
  const err = useErrorText();
  const money = useMoney();
  const toast = useToast();
  const qc = useQueryClient();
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
        <Field label={t.customers.notes} error={err.field(save.error, "notes")}>
          {(p) => <Input {...p} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />}
        </Field>
        <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label={t.app.active} />
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
      </div>
    </Sheet>
  );
}
