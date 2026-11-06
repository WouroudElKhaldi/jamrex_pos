import { useMemo, useState } from "react";
import { ChevronDown, ScrollText } from "lucide-react";
import type { AuditEventDto } from "@pos/shared";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n/i18n";
import { Badge, PageHeader } from "@/ui/layout";
import { DataTable, FilterBar, useServerList, type Column, type Filter } from "@/ui/table";
import { fetchAllPages, stamp } from "@/ui/export";

const TONE: Record<string, "ok" | "warn" | "danger" | "brand" | "neutral"> = {
  "auth.login": "ok",
  "auth.failed": "warn",
  "auth.locked": "danger",
  "employee.deactivate": "danger",
  "setup.completed": "brand",
};

const changed = (r: AuditEventDto) => r.before !== null || r.after !== null;

export function AuditPage() {
  const { t, dateTime } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const filters = useMemo<Filter<AuditEventDto>[]>(
    () => [
      { key: "q", label: t.audit.details, kind: "text" },
      { key: "at", label: t.audit.when, kind: "date" },
      { key: "actor", label: t.audit.who, kind: "text" },
      { key: "action", label: t.audit.what, kind: "text" },
    ],
    [t],
  );
  const { list, query } = useServerList<AuditEventDto>({ key: "audit", path: "/audit", filters });
  const exportRows = async () => {
    const all = await fetchAllPages<AuditEventDto>(`/audit?${query()}`);
    return [[t.audit.when, t.audit.who, t.audit.what, t.audit.details, "IP"], ...all.map((r) => [stamp(r.at), r.actorName, r.action, r.summary, r.ip])];
  };
  const columns: Column<AuditEventDto>[] = [
    { key: "summary", header: t.audit.details, primary: true, cell: (r) => <>{r.summary || r.action}{r.ip && <span className="ms-2 text-xs font-normal text-ink-3" dir="ltr">{r.ip}</span>}</> },
    { key: "at", header: t.audit.when, cell: (r) => <span className="whitespace-nowrap">{dateTime(r.at)}</span> },
    { key: "who", header: t.audit.who, cell: (r) => <span className="font-medium text-ink">{r.actorName}</span> },
    { key: "what", header: t.audit.what, cell: (r) => <Badge tone={TONE[r.action] ?? "neutral"}><span dir="ltr">{r.action}</span></Badge> },
    { key: "more", header: "", tableOnly: true, cell: (r) => changed(r) && <ChevronDown className={cn("size-4 text-ink-3 transition", open === r.id && "rotate-180")} /> },
  ];
  return (
    <>
      <PageHeader exportRows={exportRows} title={t.audit.title} subtitle={t.audit.subtitle} />
      <FilterBar list={list} />
      <DataTable
        list={list}
        columns={columns}
        rowKey={(r) => r.id}
        onRow={(r) => changed(r) && setOpen(open === r.id ? null : r.id)}
        emptyIcon={<ScrollText className="size-6" />}
        empty={t.audit.empty}
        expanded={(r) =>
          open === r.id && (
            <div className="grid gap-3 md:grid-cols-2">
              {(["before", "after"] as const).map((k) => (
                <div key={k} className="min-w-0">
                  <p className="mb-1 text-xs font-semibold text-ink-3">{t.audit[k]}</p>
                  <pre className="max-h-72 overflow-auto rounded-xl bg-surface p-3 text-xs leading-relaxed text-ink-2" dir="ltr">{r[k] === null ? "—" : JSON.stringify(r[k], null, 2)}</pre>
                </div>
              ))}
            </div>
          )
        }
      />
    </>
  );
}
