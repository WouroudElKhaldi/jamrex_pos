import { Fragment, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ChevronDown, ScrollText } from "lucide-react";
import type { AuditEventDto, Page } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n/i18n";
import { Button } from "@/ui/controls";
import { Badge, Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { fetchAllPages, stamp } from "@/ui/export";

const TONE: Record<string, "ok" | "warn" | "danger" | "brand" | "neutral"> = {
  "auth.login": "ok",
  "auth.failed": "warn",
  "auth.locked": "danger",
  "employee.deactivate": "danger",
  "setup.completed": "brand",
};

export function AuditPage() {
  const { t, dateTime } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const q = useInfiniteQuery({
    queryKey: ["audit"],
    initialPageParam: "",
    queryFn: ({ pageParam }) => api.get<Page<AuditEventDto>>(`/audit?limit=50${pageParam ? `&cursor=${pageParam}` : ""}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];

  // the whole log, not only the loaded pages (capped at 50,000 events)
  const exportRows = async () => {
    const all = await fetchAllPages<AuditEventDto>("/audit");
    return [[t.audit.when, t.audit.who, t.audit.what, t.audit.details, "IP"], ...all.map((e) => [stamp(e.at), e.actorName, e.action, e.summary, e.ip])];
  };

  return (
    <>
      <PageHeader exportRows={exportRows} title={t.audit.title} subtitle={t.audit.subtitle} />
      {q.isPending ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <EmptyState icon={<ScrollText className="size-6" />} title={t.audit.empty} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-xs text-ink-3">
              <tr>
                <th className="px-4 py-3 text-start font-medium">{t.audit.when}</th>
                <th className="px-4 py-3 text-start font-medium">{t.audit.who}</th>
                <th className="px-4 py-3 text-start font-medium">{t.audit.what}</th>
                <th className="px-4 py-3 text-start font-medium">{t.audit.details}</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => {
                const hasDiff = r.before !== null || r.after !== null;
                return (
                  <Fragment key={r.id}>
                    <tr className={cn("align-top", hasDiff && "cursor-pointer hover:bg-surface-2")} onClick={() => hasDiff && setOpen(open === r.id ? null : r.id)}>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-2">{dateTime(r.at)}</td>
                      <td className="px-4 py-3 font-medium text-ink">{r.actorName}</td>
                      <td className="px-4 py-3">
                        <Badge tone={TONE[r.action] ?? "neutral"}>
                          <span dir="ltr">{r.action}</span>
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-ink-2">
                        {r.summary}
                        {r.ip && <span className="ms-2 text-xs text-ink-3" dir="ltr">{r.ip}</span>}
                      </td>
                      <td className="px-2 py-3 text-ink-3">{hasDiff && <ChevronDown className={cn("size-4 transition", open === r.id && "rotate-180")} />}</td>
                    </tr>
                    {open === r.id && (
                      <tr className="bg-surface-2">
                        <td colSpan={5} className="px-4 py-3">
                          <div className="grid gap-3 md:grid-cols-2">
                            {(["before", "after"] as const).map((k) => (
                              <div key={k}>
                                <p className="mb-1 text-xs font-semibold text-ink-3">{t.audit[k]}</p>
                                <pre className="max-h-72 overflow-auto rounded-xl bg-surface p-3 text-xs leading-relaxed text-ink-2" dir="ltr">
                                  {r[k] === null ? "—" : JSON.stringify(r[k], null, 2)}
                                </pre>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      {q.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => void q.fetchNextPage()} loading={q.isFetchingNextPage}>
            {t.audit.more}
          </Button>
        </div>
      )}
    </>
  );
}
