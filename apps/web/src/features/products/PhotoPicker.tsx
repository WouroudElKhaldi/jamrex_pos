import { useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { Camera, ImageOff, Package } from "lucide-react";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { Button } from "@/ui/controls";

const MAX_SIDE = 800;

/** Shrink to at most 800px on the long side and re-encode as webp, so a phone photo becomes ~50 KB. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/webp", 0.85));
  // a browser without webp encoding returns png; the server accepts both
  return blob ?? file;
}

/** The item's photo: preview, choose (file or camera), remove. Calls onChange with the new URL or "". */
export function PhotoPicker({ value, onChange, disabled }: { value: string; onChange(url: string): void; disabled?: boolean }) {
  const { t } = useI18n();
  const err = useErrorText();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: async (file: File) => api.upload<{ url: string }>("/items/photo", await shrink(file).catch(() => file)),
    onSuccess: (r) => onChange(r.url),
  });

  return (
    <div className="flex items-center gap-4">
      <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-xl border border-line bg-surface-2 text-ink-3">
        {value ? <img src={value} alt="" className="size-full object-cover" referrerPolicy="no-referrer" /> : <Package className="size-8" />}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" icon={<Camera className="size-4" />} disabled={disabled || upload.isPending} onClick={() => input.current?.click()}>
            {upload.isPending ? t.products.uploadingPhoto : value ? t.products.changePhoto : t.products.choosePhoto}
          </Button>
          {value && (
            <Button type="button" variant="ghost" icon={<ImageOff className="size-4" />} disabled={disabled || upload.isPending} onClick={() => onChange("")}>
              {t.products.removePhoto}
            </Button>
          )}
        </div>
        <p className={upload.isError ? "text-xs text-danger" : "text-xs text-ink-3"}>{upload.isError ? (err.field(upload.error, "photo") ?? err.message(upload.error)) : t.products.photoHint}</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/webp,image/jpeg,image/png"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload.mutate(file);
        }}
      />
    </div>
  );
}
