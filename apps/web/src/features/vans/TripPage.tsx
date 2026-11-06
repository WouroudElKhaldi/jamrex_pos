import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Navigation, ShieldCheck, Truck } from "lucide-react";
import { VAN_POSITION_RETENTION_DAYS, type PositionFix, type TrackingMeDto, type TrackServerMessage, type TripDto, type VanDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button, Field, Input, Select } from "@/ui/controls";
import { Alert, Card, PageHeader, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { useTrackingSocket } from "./socket";
import { useAgo, useNow } from "./VanMapPage";

/** at most one position a second goes to the server */
const SEND_EVERY_MS = 1000;

type GpsProblem = "denied" | "unavailable" | "insecure" | null;

/**
 * The distributor's page, opened on their phone: agree to location sharing once, start a trip in a
 * van, and while the trip is open this page sends the phone's position. Ending the trip (or leaving
 * the page) stops it.
 */
export function TripPage() {
  const { t } = useI18n();
  const me = useQuery({ queryKey: ["vans", "me"], queryFn: () => api.get<TrackingMeDto>("/vans/tracking/me") });

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t.vans.tripTitle} subtitle={t.vans.tripSubtitle} />
      {me.isPending ? <Spinner /> : !me.data ? null : !me.data.consented ? <Consent /> : me.data.openTrip ? <Tracking trip={me.data.openTrip} /> : <StartTrip />}
    </div>
  );
}

function Consent() {
  const { t, f, number } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const accept = useMutation({
    mutationFn: () => api.post<TrackingMeDto>("/vans/tracking/consent"),
    onSuccess: (data) => qc.setQueryData(["vans", "me"], data),
  });
  return (
    <Card className="p-6">
      <div className="mb-4 flex items-center gap-3">
        <div className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand">
          <ShieldCheck className="size-5" />
        </div>
        <h2 className="text-lg font-semibold text-ink">{t.vans.consentTitle}</h2>
      </div>
      <ul className="flex list-disc flex-col gap-2 ps-5 text-sm leading-relaxed text-ink-2">
        <li>{t.vans.consent1}</li>
        <li>{t.vans.consent2}</li>
        <li>{f(t.vans.consent3, { n: number(VAN_POSITION_RETENTION_DAYS) })}</li>
      </ul>
      {accept.isError && <div className="mt-4"><Alert>{err.message(accept.error)}</Alert></div>}
      <Button className="mt-6 w-full" size="lg" loading={accept.isPending} onClick={() => accept.mutate()}>
        {t.vans.consentAccept}
      </Button>
    </Card>
  );
}

function StartTrip() {
  const { t } = useI18n();
  const err = useErrorText();
  const qc = useQueryClient();
  const vans = useQuery({ queryKey: ["vans", "list"], queryFn: () => api.get<VanDto[]>("/vans") });
  const free = (vans.data ?? []).filter((v) => v.active && !v.openTripId);
  const [vanId, setVanId] = useState("");
  const [destination, setDestination] = useState("");
  const start = useMutation({
    mutationFn: () => api.post<TripDto>("/vans/trips", { vanId, destination }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["vans"] });
    },
  });
  const selected = free.some((v) => v.id === vanId) ? vanId : "";

  return (
    <Card className="flex flex-col gap-4 p-6">
      <p className="flex items-center gap-2 text-sm text-ok">
        <ShieldCheck className="size-4" />
        {t.vans.consentGiven}
      </p>
      {vans.isPending ? (
        <Spinner />
      ) : free.length === 0 ? (
        <Alert tone="warn">{(vans.data ?? []).some((v) => v.active) ? t.vans.allVansBusy : t.vans.noVans}</Alert>
      ) : (
        <>
          <Field label={t.vans.pickVan} error={err.field(start.error, "vanId")}>
            {(p) => (
              <Select {...p} value={selected} onChange={(e) => setVanId(e.target.value)}>
                <option value="" disabled>{t.vans.pickVanPlaceholder}</option>
                {free.map((v) => (
                  <option key={v.id} value={v.id}>{v.plate ? `${v.name} (${v.plate})` : v.name}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={`${t.vans.destination} (${t.app.optional})`} error={err.field(start.error, "destination")}>
            {(p) => <Input {...p} value={destination} maxLength={120} placeholder={t.vans.destinationHint} onChange={(e) => setDestination(e.target.value)} />}
          </Field>
          {start.isError && !err.field(start.error, "vanId") && <Alert>{err.message(start.error)}</Alert>}
          <Button size="lg" icon={<Truck className="size-5" />} disabled={!selected} loading={start.isPending} onClick={() => start.mutate()}>
            {t.vans.startTrip}
          </Button>
        </>
      )}
    </Card>
  );
}

function Tracking({ trip }: { trip: TripDto }) {
  const { t, f, dateTime } = useI18n();
  const { me } = useSession();
  const err = useErrorText();
  const toast = useToast();
  const qc = useQueryClient();
  const now = useNow();
  const ago = useAgo();
  const [problem, setProblem] = useState<GpsProblem>(window.isSecureContext && "geolocation" in navigator ? null : "insecure");
  const [lastSent, setLastSent] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [destination, setDestination] = useState(trip.destination);

  const finish = useCallback(
    (text: string) => {
      toast("ok", text);
      void qc.invalidateQueries({ queryKey: ["vans"] });
    },
    [qc, toast],
  );

  const onMessage = useCallback(
    (msg: TrackServerMessage) => {
      if (msg.t === "ended" && msg.tripId === trip.id) finish(t.vans.tripEndedElsewhere);
    },
    [trip.id, finish, t],
  );
  const socket = useTrackingSocket("driver", me.branchId, true, onMessage);
  const sendRef = useRef(socket.send);
  sendRef.current = socket.send;

  // the phone's GPS, only while this trip is open and this page is on screen. The newest fix waits
  // in `pending` and goes out on the next tick once the socket is ready (so at most one a second,
  // and the first fix isn't lost if it arrives before the socket is up).
  useEffect(() => {
    if (!window.isSecureContext || !("geolocation" in navigator)) return;
    let pending: PositionFix | null = null;
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        setProblem(null);
        pending = {
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: Number.isFinite(p.coords.accuracy) ? Math.min(p.coords.accuracy, 100_000) : null,
          speed: p.coords.speed != null && Number.isFinite(p.coords.speed) ? Math.min(Math.max(p.coords.speed, 0), 100) : null,
          heading: p.coords.heading != null && Number.isFinite(p.coords.heading) ? p.coords.heading % 360 : null,
          at: Math.round(p.timestamp || Date.now()),
        };
      },
      (e) => setProblem(e.code === e.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    );
    const tick = setInterval(() => {
      if (pending && sendRef.current({ t: "pos", tripId: trip.id, fix: pending })) {
        pending = null;
        setLastSent(new Date().toISOString());
      }
    }, SEND_EVERY_MS);
    return () => {
      clearInterval(tick);
      navigator.geolocation.clearWatch(watch);
    };
  }, [trip.id]);

  // keep the screen on: most phones pause the page (and its GPS) when the screen sleeps
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = async () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (gone) void lock.release();
      } catch {
        /* not allowed (battery saver): the hint on screen still asks to keep it on */
      }
    };
    void take();
    document.addEventListener("visibilitychange", take);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", take);
      void lock?.release();
    };
  }, []);

  const end = useMutation({
    mutationFn: () => api.post<TripDto>(`/vans/trips/${trip.id}/end`),
    onSuccess: () => finish(t.vans.tripEnded),
  });
  const saveDest = useMutation({
    mutationFn: () => api.put<TripDto>(`/vans/trips/${trip.id}/destination`, { destination }),
    onSuccess: () => {
      toast("ok", t.app.saved);
      void qc.invalidateQueries({ queryKey: ["vans", "me"] });
    },
  });

  const problemText = problem === "denied" ? t.vans.gpsDenied : problem === "unavailable" ? t.vans.gpsUnavailable : problem === "insecure" ? t.vans.gpsInsecure : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[var(--radius-card)] bg-ok p-5 text-white shadow-[var(--shadow-card)]" role="status">
        <p className="flex items-center gap-2 text-lg font-semibold">
          <span className="relative flex size-3">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-75" />
            <span className="relative inline-flex size-3 rounded-full bg-white" />
          </span>
          {t.vans.trackingOn}
        </p>
        <p className="mt-1 text-sm opacity-90">{t.vans.trackingOnHint}</p>
        <p className="mt-3 flex items-center gap-1.5 text-sm">
          <Navigation className="size-4" />
          {lastSent ? f(t.vans.lastSent, { ago: ago(lastSent, now) }) : t.vans.waitingGps}
        </p>
      </div>
      {problemText && <Alert>{problemText}</Alert>}
      {socket.state !== "ready" && !socket.refused && <Alert tone="warn">{t.vans.offline}</Alert>}
      {socket.refused && <Alert>{t.errors.forbidden}</Alert>}

      <Card className="flex flex-col gap-4 p-5">
        <div className="flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand">
            <Truck className="size-5" />
          </div>
          <div>
            <p className="font-semibold text-ink"><bdi>{trip.vanName}</bdi></p>
            <p className="text-sm text-ink-2">{f(t.vans.since, { time: dateTime(trip.startedAt) })}</p>
          </div>
        </div>
        <Field label={t.vans.destination} error={err.field(saveDest.error, "destination")}>
          {(p) => (
            <div className="flex gap-2">
              <Input {...p} value={destination} maxLength={120} placeholder={t.vans.destinationHint} onChange={(e) => setDestination(e.target.value)} />
              <Button variant="secondary" icon={<MapPin className="size-4" />} disabled={destination.trim() === trip.destination} loading={saveDest.isPending} onClick={() => saveDest.mutate()}>
                {t.app.save}
              </Button>
            </div>
          )}
        </Field>
      </Card>

      {end.isError && <Alert>{err.message(end.error)}</Alert>}
      {confirmEnd ? (
        <Card className="flex flex-col gap-3 p-5">
          <p className="text-sm text-ink">{t.vans.endOwnTripConfirm}</p>
          <div className="flex gap-2">
            <Button className="flex-1" size="lg" variant="danger" loading={end.isPending} onClick={() => end.mutate()}>{t.vans.endTrip}</Button>
            <Button size="lg" variant="secondary" onClick={() => setConfirmEnd(false)}>{t.app.cancel}</Button>
          </div>
        </Card>
      ) : (
        <Button size="lg" variant="danger" onClick={() => setConfirmEnd(true)}>{t.vans.endTrip}</Button>
      )}
    </div>
  );
}
