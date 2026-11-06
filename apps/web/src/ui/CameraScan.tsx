import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { cameraScanSupported } from "@/lib/scanner";
import { cn } from "@/lib/cn";
import { useI18n } from "@/i18n/i18n";
import { Sheet } from "./layout";

interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => Detector;
  }
}

/**
 * For phones and tablets without a scanner: reads a barcode with the camera. Shown only where the
 * browser can read barcodes itself (Chrome on Android); nothing is installed or sent anywhere.
 * `keepOpen`: stays open for the next code (receiving a delivery), otherwise closes after one.
 */
export function CameraScanButton({ onCode, className, keepOpen = false }: { onCode(code: string): void; className?: string; keepOpen?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!cameraScanSupported) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn("flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 text-sm font-medium text-ink-2 hover:border-brand hover:text-ink", className)}>
        <Camera className="size-4" />
        {t.scanner.camera}
      </button>
      {open && (
        <CameraSheet
          onClose={() => setOpen(false)}
          onCode={(c) => {
            onCode(c);
            if (!keepOpen) setOpen(false);
          }}
        />
      )}
    </>
  );
}

function CameraSheet({ onCode, onClose }: { onCode(code: string): void; onClose(): void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [last, setLast] = useState("");
  const handler = useRef(onCode);
  handler.current = onCode;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    let lastCode = "";
    let lastAt = 0;
    const detector = new window.BarcodeDetector!({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stop) return;
        video.current!.srcObject = stream;
        await video.current!.play();
        const tick = async () => {
          if (stop || !video.current) return;
          try {
            const found = await detector.detect(video.current);
            const code = found[0]?.rawValue;
            // the same label held in view is one scan, not one per frame
            if (code && (code !== lastCode || performance.now() - lastAt > 2000)) {
              lastCode = code;
              lastAt = performance.now();
              setLast(code);
              navigator.vibrate?.(60);
              handler.current(code);
            }
          } catch {
            // a frame that could not be read: try the next
          }
          setTimeout(tick, 180);
        };
        void tick();
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  return (
    <Sheet open onClose={onClose} title={t.scanner.cameraTitle}>
      {failed ? (
        <p className="text-sm text-danger">{t.scanner.cameraFailed}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video ref={video} className="aspect-[4/3] w-full object-cover" muted playsInline />
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-red-500/80 shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
          </div>
          <p className="text-center text-sm text-ink-3">{last ? <bdi dir="ltr" className="font-mono text-ink">{last}</bdi> : t.scanner.cameraHint}</p>
        </div>
      )}
    </Sheet>
  );
}
