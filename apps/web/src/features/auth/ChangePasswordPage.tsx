import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { AuthLayout } from "./AuthLayout";
import { ChangePasswordForm } from "./ChangePasswordForm";

/** Shown when an admin set the password: the employee must choose their own before anything else. */
export function ChangePasswordPage() {
  const { t } = useI18n();
  const { me, signOut } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  return (
    <AuthLayout title={t.auth.changeTitle} subtitle={t.auth.changeSubtitle}>
      <p className="mb-4 text-center text-sm font-medium text-ink">{me.displayName}</p>
      <ChangePasswordForm
        onDone={async () => {
          await qc.invalidateQueries({ queryKey: ["me"] });
          navigate("/", { replace: true });
        }}
      />
      <button onClick={() => void signOut()} className="mt-4 w-full text-center text-sm text-ink-3 hover:text-ink">
        {t.shell.signOut}
      </button>
    </AuthLayout>
  );
}
