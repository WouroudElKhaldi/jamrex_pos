import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { Button, Field, Input } from "@/ui/controls";
import { Alert } from "@/ui/layout";

export function ChangePasswordForm({ onDone }: { onDone(): void }) {
  const { t } = useI18n();
  const err = useErrorText();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const mismatch = confirm.length > 0 && next !== confirm;

  const change = useMutation({
    mutationFn: () => api.post("/auth/password", { current, next }),
    onSuccess: onDone,
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!mismatch) change.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {change.isError && <Alert>{err.message(change.error)}</Alert>}
      <Field label={t.auth.current} error={err.field(change.error, "current")}>
        {(p) => <Input {...p} type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" dir="ltr" autoFocus />}
      </Field>
      <Field label={t.auth.next} hint={t.auth.hint} error={err.field(change.error, "next")}>
        {(p) => <Input {...p} type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" dir="ltr" minLength={10} />}
      </Field>
      <Field label={t.auth.confirm} error={mismatch ? t.auth.mismatch : undefined}>
        {(p) => <Input {...p} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" dir="ltr" />}
      </Field>
      <Button type="submit" size="lg" loading={change.isPending} disabled={!current || next.length < 10 || next !== confirm} className="mt-2">
        {t.app.save}
      </Button>
    </form>
  );
}
