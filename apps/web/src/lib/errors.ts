import { useI18n } from "@/i18n/i18n";
import { ApiFailure } from "./api";

/** Turns any error into translated text: a headline plus per-field messages. */
export function useErrorText() {
  const { t, f } = useI18n();
  // codes may carry one argument after a colon, e.g. "barcode_taken:6291234560011"
  const field = (raw: string) => {
    const [code = raw, value = ""] = raw.split(/:(.*)/s);
    const text = (t.fieldErrors as Record<string, string>)[code];
    return text ? f(text, { value }) : raw;
  };

  return {
    message(err: unknown): string {
      if (!(err instanceof ApiFailure)) return t.errors.internal;
      const base = (t.errors as Record<string, string>)[err.code] ?? t.errors.internal;
      // a field-less "_" message (e.g. cannot_edit_self) is more useful than the generic headline
      const general = err.fields["_"]?.[0];
      const text = general ? field(general) : base;
      return err.code === "internal" && err.requestId ? `${text} ${f(t.errors.reference, { id: err.requestId.slice(0, 8) })}` : text;
    },
    /** first message for a field path such as "owner.password" */
    field(err: unknown, path: string): string | undefined {
      if (!(err instanceof ApiFailure)) return undefined;
      const code = err.fields[path]?.[0];
      return code ? field(code) : undefined;
    },
  };
}
