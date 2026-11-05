import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { Button, Field, Input } from "@/ui/controls";
import { Alert } from "@/ui/layout";
import { AuthLayout } from "./AuthLayout";

export function LoginPage() {
  const { t } = useI18n();
  const err = useErrorText();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const login = useMutation({
    mutationFn: () => api.post("/auth/login", { username: username.trim().toLowerCase(), password }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["me"] });
      navigate("/", { replace: true });
    },
    onError: () => setPassword(""),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate();
  };

  return (
    <AuthLayout title={t.auth.title} subtitle={t.auth.subtitle}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {login.isError && <Alert>{err.message(login.error)}</Alert>}
        <Field label={t.auth.username}>
          {(p) => (
            <Input {...p} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr" autoFocus required />
          )}
        </Field>
        <Field label={t.auth.password}>
          {(p) => <Input {...p} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" required />}
        </Field>
        <Button type="submit" size="lg" loading={login.isPending} disabled={!username || !password} className="mt-2">
          {t.auth.submit}
        </Button>
      </form>
    </AuthLayout>
  );
}
