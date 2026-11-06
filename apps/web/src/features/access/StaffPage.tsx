import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown, KeyRound, LogOut, Lock, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { PERMISSIONS, type BranchDto, type EmployeeDto, type EmployeeUpdateInput, type RoleDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select, Switch } from "@/ui/controls";
import { Alert, Badge, Card, EmptyState, PageHeader, Sheet, Spinner } from "@/ui/layout";
import { FilterBar, Pager, useClientList, type Filter } from "@/ui/table";
import { useToast } from "@/ui/toast";

type Draft = EmployeeUpdateInput & { id?: string; password: string; isOwner: boolean };

const blank = (): Draft => ({ displayName: "", username: "", email: null, active: true, roles: [], overrides: [], password: "", isOwner: false });

export const useBranches = () => useQuery({ queryKey: ["branches"], queryFn: () => api.get<BranchDto[]>("/branches") });
const useRoles = () => useQuery({ queryKey: ["roles"], queryFn: () => api.get<RoleDto[]>("/roles") });

export function StaffPage() {
  const { t, pick, ago } = useI18n();
  const { me, can } = useSession();
  const employees = useQuery({ queryKey: ["employees"], queryFn: () => api.get<EmployeeDto[]>("/employees") });
  const listFilters = useMemo<Filter<NonNullable<typeof employees.data>[number]>[]>(
    () => [
      { key: "q", label: t.app.search, kind: "text", get: (r) => `${r.displayName} ${r.username} ${r.email ?? ""}` },
      { key: "active", label: t.exporting.active, kind: "select", options: [{ value: "yes", label: t.exporting.yes }, { value: "no", label: t.exporting.no }], get: (r) => (r.active ? "yes" : "no") },
    ],
    [t],
  );
  const { list } = useClientList<NonNullable<typeof employees.data>[number]>({ rows: employees.data, filters: listFilters, loading: employees.isPending });
  const roles = useRoles();
  const branches = useBranches();
  const [draft, setDraft] = useState<Draft | null>(null);
  const canEdit = can("staff.manage");

  const roleName = (id: string) => {
    const r = roles.data?.find((x) => x.id === id);
    return r ? pick(r) : "…";
  };
  const branchName = (id: string | null) => {
    if (id === null) return t.staff.allBranches;
    const b = branches.data?.find((x) => x.id === id);
    return b ? pick(b) : "…";
  };

  const exRoles = useRoles();
  const exBranches = useBranches();
  const exportRows = () => {
    const roleName = (id: string) => {
      const r = exRoles.data?.find((x) => x.id === id);
      return r ? pick(r) : "";
    };
    const branchName = (id: string | null) => {
      const b = id ? exBranches.data?.find((x) => x.id === id) : null;
      return b ? pick(b) : t.staff.allBranches;
    };
    return [
      [t.staff.displayName, t.staff.username, t.staff.email, t.staff.roles, t.staff.lastSeen, t.exporting.active],
      ...(employees.data ?? []).map((e) => [
        e.displayName,
        e.username,
        e.email ?? "",
        e.isOwner ? t.staff.owner : e.roles.map((r) => `${roleName(r.roleId)} (${branchName(r.branchId)})`).join("، "),
        e.lastSeenAt ? e.lastSeenAt.slice(0, 16).replace("T", " ") : t.staff.never,
        e.active ? (e.locked ? t.staff.locked : t.exporting.yes) : t.exporting.no,
      ]),
    ];
  };

  return (
    <>
      <PageHeader exportRows={exportRows}
        title={t.staff.title}
        subtitle={t.staff.subtitle}
        actions={canEdit && <Button icon={<UserPlus className="size-4" />} onClick={() => setDraft(blank())}>{t.staff.add}</Button>}
      />
      <FilterBar list={list} />
      {employees.isPending ? (
        <Spinner />
      ) : employees.isError ? (
        <Alert>{t.errors.internal}</Alert>
      ) : employees.data.length === 0 ? (
        <EmptyState icon={<Users className="size-6" />} title={t.staff.empty} />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {list.rows.map((e) => {
              const editable = canEdit && e.id !== me.id && (!e.isOwner || me.isOwner);
              return (
                <li key={e.id}>
                  <button
                    disabled={!editable}
                    onClick={() =>
                      setDraft({
                        id: e.id,
                        displayName: e.displayName,
                        username: e.username,
                        email: e.email,
                        active: e.active,
                        isOwner: e.isOwner,
                        roles: e.roles,
                        overrides: e.overrides as Draft["overrides"],
                        password: "",
                      })
                    }
                    className="flex w-full flex-wrap items-center gap-4 px-5 py-4 text-start transition enabled:hover:bg-surface-2 disabled:cursor-default"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand">
                      {e.displayName.trim().charAt(0)}
                    </span>
                    <div className="min-w-40 flex-1">
                      <p className="flex items-center gap-2 font-medium text-ink">
                        {e.displayName}
                        {e.isOwner && <Crown className="size-4 text-warn" aria-label={t.staff.owner} />}
                      </p>
                      <p className="text-xs text-ink-3" dir="ltr">
                        @{e.username}
                      </p>
                    </div>
                    <div className="flex flex-1 flex-wrap gap-1.5">
                      {e.isOwner ? (
                        <Badge tone="warn">{t.staff.owner}</Badge>
                      ) : e.roles.length === 0 ? (
                        <Badge>{t.staff.noRoles}</Badge>
                      ) : (
                        e.roles.map((r) => (
                          <Badge key={`${r.roleId}-${r.branchId}`} tone="brand">
                            {roleName(r.roleId)} · {branchName(r.branchId)}
                          </Badge>
                        ))
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-ink-3">
                      {!e.active && <Badge tone="danger">{t.app.inactive}</Badge>}
                      {e.locked && (
                        <Badge tone="warn">
                          <Lock className="size-3" />
                          {t.staff.locked}
                        </Badge>
                      )}
                      <span>
                        {t.staff.lastSeen}: {e.lastSeenAt ? ago(e.lastSeenAt) : t.staff.never}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Pager list={list} />
      {draft && roles.data && branches.data && (
        <EmployeeEditor draft={draft} roles={roles.data} branches={branches.data} onClose={() => setDraft(null)} />
      )}
    </>
  );
}

function EmployeeEditor({ draft, roles, branches, onClose }: { draft: Draft; roles: RoleDto[]; branches: BranchDto[]; onClose(): void }) {
  const { t, pick, locale } = useI18n();
  const { can } = useSession();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(draft);
  const [newPassword, setNewPassword] = useState("");
  const isNew = !d.id;

  const done = async (msg: string) => {
    await qc.invalidateQueries({ queryKey: ["employees"] });
    await qc.invalidateQueries({ queryKey: ["roles"] });
    toast("ok", msg);
  };

  const save = useMutation({
    mutationFn: () => {
      const { id, password, isOwner: _o, ...body } = d;
      return id ? api.put(`/employees/${id}`, body) : api.post("/employees", { ...body, password });
    },
    onSuccess: async () => {
      await done(t.app.saved);
      onClose();
    },
  });
  const reset = useMutation({
    mutationFn: () => api.post(`/employees/${d.id}/password`, { password: newPassword }),
    onSuccess: async () => {
      setNewPassword("");
      await done(t.staff.resetDone);
    },
  });
  const signOutAll = useMutation({
    mutationFn: () => api.del(`/employees/${d.id}/sessions`),
    onSuccess: () => done(t.staff.signedOut),
  });

  const activeRoles = roles.filter((r) => r.active);

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? t.staff.add : t.staff.edit}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t.app.cancel}
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!d.displayName.trim() || !d.username || (isNew && d.password.length < 10)}>
            {t.app.save}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {save.isError && <Alert>{err.message(save.error)}</Alert>}
        <Field label={t.staff.displayName} error={err.field(save.error, "displayName")}>
          {(p) => <Input {...p} value={d.displayName} onChange={(e) => setD({ ...d, displayName: e.target.value })} autoFocus={isNew} />}
        </Field>
        <Field label={t.staff.username} error={err.field(save.error, "username")}>
          {(p) => (
            <Input {...p} value={d.username} onChange={(e) => setD({ ...d, username: e.target.value.toLowerCase() })} dir="ltr" autoCapitalize="none" spellCheck={false} autoComplete="off" />
          )}
        </Field>
        <Field label={`${t.staff.email} (${t.app.optional})`} error={err.field(save.error, "email")}>
          {(p) => <Input {...p} type="email" value={d.email ?? ""} onChange={(e) => setD({ ...d, email: e.target.value || null })} dir="ltr" />}
        </Field>
        {isNew && (
          <Field label={t.staff.tempPassword} hint={t.staff.tempPasswordHint} error={err.field(save.error, "password")}>
            {(p) => <Input {...p} type="password" value={d.password} onChange={(e) => setD({ ...d, password: e.target.value })} dir="ltr" autoComplete="new-password" />}
          </Field>
        )}

        {!d.isOwner && (
          <section className="flex flex-col gap-3">
            <div>
              <h3 className="font-semibold text-ink">{t.staff.roles}</h3>
              <p className="text-xs text-ink-3">{t.staff.rolesHint}</p>
            </div>
            {d.roles.map((r, i) => (
              <div key={i} className="flex items-center gap-2">
                <Select value={r.roleId} onChange={(e) => setD({ ...d, roles: d.roles.map((x, j) => (j === i ? { ...x, roleId: e.target.value } : x)) })}>
                  {activeRoles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {pick(role)}
                    </option>
                  ))}
                </Select>
                <Select
                  value={r.branchId ?? ""}
                  onChange={(e) => setD({ ...d, roles: d.roles.map((x, j) => (j === i ? { ...x, branchId: e.target.value || null } : x)) })}
                >
                  <option value="">{t.staff.allBranches}</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {pick(b)}
                    </option>
                  ))}
                </Select>
                <button type="button" onClick={() => setD({ ...d, roles: d.roles.filter((_, j) => j !== i) })} className="rounded-lg p-2 text-ink-3 hover:bg-danger-soft hover:text-danger" aria-label="remove">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
            {activeRoles.length > 0 && (
              <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} className="self-start" onClick={() => setD({ ...d, roles: [...d.roles, { roleId: activeRoles[0]!.id, branchId: null }] })}>
                {t.staff.addRole}
              </Button>
            )}
            {err.field(save.error, "roles") && <p className="text-xs text-danger">{err.field(save.error, "roles")}</p>}
          </section>
        )}

        {!d.isOwner && (
          <section className="flex flex-col gap-3">
            <div>
              <h3 className="font-semibold text-ink">{t.staff.overrides}</h3>
              <p className="text-xs text-ink-3">{t.staff.overridesHint}</p>
            </div>
            {d.overrides.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <Select
                  value={o.key}
                  onChange={(e) => setD({ ...d, overrides: d.overrides.map((x, j) => (j === i ? { ...x, key: e.target.value as typeof x.key } : x)) })}
                >
                  {PERMISSIONS.map((p) => (
                    <option key={p.key} value={p.key}>
                      {locale === "ar" ? p.ar : p.en}
                    </option>
                  ))}
                </Select>
                <Select
                  value={o.effect}
                  className="w-28"
                  onChange={(e) => setD({ ...d, overrides: d.overrides.map((x, j) => (j === i ? { ...x, effect: e.target.value as "GRANT" | "DENY" } : x)) })}
                >
                  <option value="GRANT">{t.staff.grant}</option>
                  <option value="DENY">{t.staff.deny}</option>
                </Select>
                <button type="button" onClick={() => setD({ ...d, overrides: d.overrides.filter((_, j) => j !== i) })} className="rounded-lg p-2 text-ink-3 hover:bg-danger-soft hover:text-danger" aria-label="remove">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="size-4" />}
              className="self-start"
              onClick={() => setD({ ...d, overrides: [...d.overrides, { key: PERMISSIONS[0].key, effect: "DENY", limit: null, scope: "BRANCH" }] })}
            >
              {t.app.add}
            </Button>
          </section>
        )}

        <div>
          <Switch checked={d.active} onChange={(active) => setD({ ...d, active })} label={t.app.active} />
          <p className="mt-1 text-xs text-ink-3">{t.staff.activeHint}</p>
        </div>

        {!isNew && (
          <section className="flex flex-col gap-3 rounded-2xl border border-line p-4">
            {reset.isError && <Alert>{err.message(reset.error)}</Alert>}
            <Field label={t.staff.resetPassword} hint={t.staff.tempPasswordHint} error={err.field(reset.error, "password")}>
              {(p) => (
                <div className="flex gap-2">
                  <Input {...p} type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} dir="ltr" autoComplete="new-password" />
                  <Button variant="secondary" icon={<KeyRound className="size-4" />} onClick={() => reset.mutate()} loading={reset.isPending} disabled={newPassword.length < 10}>
                    {t.app.save}
                  </Button>
                </div>
              )}
            </Field>
            {can("sessions.manage") && (
              <Button variant="ghost" icon={<LogOut className="size-4 rtl:-scale-x-100" />} className="self-start text-danger" onClick={() => signOutAll.mutate()} loading={signOutAll.isPending}>
                {t.staff.signOutAll}
              </Button>
            )}
          </section>
        )}
      </div>
    </Sheet>
  );
}
