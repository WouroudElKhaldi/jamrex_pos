import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { MapPin, Navigation, Truck } from "lucide-react";
import L from "leaflet";
import type { TrackServerMessage, TripDto } from "@pos/shared";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useErrorText } from "@/lib/errors";
import { useI18n } from "@/i18n/i18n";
import { useSession } from "@/app/session";
import { Button } from "@/ui/controls";
import { Alert, Badge, Card, EmptyState, PageHeader, Spinner } from "@/ui/layout";
import { useToast } from "@/ui/toast";
import { useTrackingSocket } from "./socket";
import { MapBox, useLeafletMap, vanIcon } from "./VanMap";

/** a van with no position for this long shows grey */
const STALE_MS = 60_000;

/** Re-renders every second so "N s ago" stays true. */
export function useNow(everyMs = 1000): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

export function useAgo() {
  const { t, f, number, ago } = useI18n();
  return (iso: string, now: number) => {
    const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
    return s < 90 ? f(t.vans.secondsAgo, { n: number(s) }) : ago(iso);
  };
}

/** The owner's live map: every van out on a trip, moving as the drivers' phones report. */
export function VanMapPage() {
  const { t } = useI18n();
  const { me, can } = useSession();
  const live = useQuery({ queryKey: ["vans", "live", me.branchId], queryFn: () => api.get<TripDto[]>("/vans/live") });
  const [trips, setTrips] = useState<Map<string, TripDto>>(new Map());
  const { ref, map } = useLeafletMap();
  const markers = useRef(new Map<string, { marker: L.Marker; stale: boolean }>());
  const fitted = useRef(false);
  const now = useNow();
  const ago = useAgo();

  useEffect(() => {
    if (live.data) setTrips(new Map(live.data.map((x) => [x.id, x])));
  }, [live.data]);

  const onMessage = useCallback(
    (msg: TrackServerMessage) => {
      if (msg.t === "ready") void live.refetch(); // (re)connected: catch up on anything missed
      else if (msg.t === "pos")
        setTrips((prev) => {
          const trip = prev.get(msg.tripId);
          if (!trip) {
            void live.refetch();
            return prev;
          }
          return new Map(prev).set(msg.tripId, { ...trip, last: msg.pos });
        });
      else if (msg.t === "trip") setTrips((prev) => new Map(prev).set(msg.trip.id, { ...msg.trip, last: msg.trip.last ?? prev.get(msg.trip.id)?.last ?? null }));
      else if (msg.t === "trip_end")
        setTrips((prev) => {
          const next = new Map(prev);
          next.delete(msg.tripId);
          return next;
        });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const socket = useTrackingSocket("map", me.branchId, true, onMessage);

  // markers follow the trips; only touched when a position or the stale state changes
  useEffect(() => {
    if (!map) return;
    const seen = new Set<string>();
    for (const trip of trips.values()) {
      if (!trip.last) continue;
      seen.add(trip.id);
      const pos: L.LatLngTuple = [trip.last.lat, trip.last.lng];
      const stale = now - new Date(trip.last.at).getTime() > STALE_MS;
      const m = markers.current.get(trip.id);
      if (!m) {
        const marker = L.marker(pos, { icon: vanIcon(trip.vanName, stale), keyboard: false }).addTo(map);
        const tip = document.createElement("div");
        tip.textContent = [trip.employeeName, trip.destination].filter(Boolean).join(" · ");
        marker.bindTooltip(tip, { direction: "top", offset: [0, -14] });
        markers.current.set(trip.id, { marker, stale });
      } else {
        const ll = m.marker.getLatLng();
        if (ll.lat !== pos[0] || ll.lng !== pos[1]) m.marker.setLatLng(pos);
        if (m.stale !== stale) {
          m.marker.setIcon(vanIcon(trip.vanName, stale));
          m.stale = stale;
        }
        const tip = m.marker.getTooltip()?.getContent();
        if (tip instanceof HTMLElement) tip.textContent = [trip.employeeName, trip.destination].filter(Boolean).join(" · ");
      }
    }
    for (const [id, m] of markers.current) {
      if (!seen.has(id)) {
        m.marker.remove();
        markers.current.delete(id);
      }
    }
    // frame all vans once, the first time there are any; after that the owner's pan and zoom stay
    if (!fitted.current && seen.size > 0) {
      fitted.current = true;
      const pts = [...trips.values()].filter((x) => x.last).map((x) => [x.last!.lat, x.last!.lng] as L.LatLngTuple);
      map.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 15 });
    }
  }, [map, trips, now]);

  const list = [...trips.values()].sort((a, b) => a.vanName.localeCompare(b.vanName));

  return (
    <>
      <PageHeader
        title={t.vans.mapTitle}
        subtitle={t.vans.mapSubtitle}
        actions={
          socket.state === "ready" ? (
            <Badge tone="ok">
              <span className="size-2 animate-pulse rounded-full bg-ok" />
              {t.vans.live}
            </Badge>
          ) : (
            <Badge tone="warn">{t.vans.reconnecting}</Badge>
          )
        }
      />
      {socket.refused && <div className="mb-4"><Alert>{t.errors.forbidden}</Alert></div>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <MapBox mapRef={ref} className="h-[60vh] min-h-80 lg:h-[calc(100vh-11rem)]" />
        <div className="flex flex-col gap-3">
          {live.isPending ? (
            <Spinner />
          ) : list.length === 0 ? (
            <EmptyState icon={<Truck className="size-6" />} title={t.vans.noActive} />
          ) : (
            list.map((trip) => (
              <TripCard
                key={trip.id}
                trip={trip}
                lastText={trip.last ? ago(trip.last.at, now) : t.vans.noFixYet}
                stale={!trip.last || now - new Date(trip.last.at).getTime() > STALE_MS}
                canEnd={can("vans.manage")}
                onFocus={() => trip.last && map?.flyTo([trip.last.lat, trip.last.lng], Math.max(map.getZoom(), 15))}
              />
            ))
          )}
        </div>
      </div>
    </>
  );
}

function TripCard({ trip, lastText, stale, canEnd, onFocus }: { trip: TripDto; lastText: string; stale: boolean; canEnd: boolean; onFocus(): void }) {
  const { t, f, number } = useI18n();
  const err = useErrorText();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const end = useMutation({
    mutationFn: () => api.post<TripDto>(`/vans/trips/${trip.id}/end`),
    onSuccess: () => toast("ok", t.vans.tripEnded),
    onError: (e) => toast("danger", err.message(e)),
  });
  return (
    <Card className="p-4">
      <button className="flex w-full items-start gap-3 text-start" onClick={onFocus} disabled={!trip.last}>
        <div className={cn("grid size-10 shrink-0 place-items-center rounded-xl", stale ? "bg-surface-2 text-ink-3" : "bg-brand-soft text-brand")}>
          <Truck className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink" dir="auto">{trip.vanName}</p>
          <p className="text-sm text-ink-2" dir="auto">{trip.employeeName}</p>
          <p className="mt-1 flex items-center gap-1 text-sm text-ink-2">
            <MapPin className="size-3.5 shrink-0" />
            <span className="truncate" dir="auto">{trip.destination || t.vans.noDestination}</span>
          </p>
          <p className={cn("mt-1 flex flex-wrap items-center gap-x-2 text-xs", stale ? "text-warn" : "text-ink-3")}>
            <Navigation className="size-3" />
            {t.vans.lastUpdate}: {lastText}
            {trip.last?.speed != null && trip.last.speed > 0.5 && <span>· {f(t.vans.speed, { n: number(Math.round(trip.last.speed * 3.6)) })}</span>}
          </p>
        </div>
      </button>
      {canEnd && (
        <div className="mt-3 border-t border-line pt-3">
          {confirm ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-ink">{f(t.vans.endTripConfirm, { name: `\u2068${trip.employeeName}\u2069` /* isolated, so a Latin name doesn't flip the Arabic sentence */ })}</p>
              <div className="flex gap-2">
                <Button size="sm" variant="danger" loading={end.isPending} onClick={() => end.mutate()}>{t.vans.endTrip}</Button>
                <Button size="sm" variant="secondary" onClick={() => setConfirm(false)}>{t.app.cancel}</Button>
              </div>
            </div>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirm(true)}>{t.vans.endTrip}</Button>
          )}
        </div>
      )}
    </Card>
  );
}
