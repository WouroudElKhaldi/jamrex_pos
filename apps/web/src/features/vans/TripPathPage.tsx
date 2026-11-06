import { useEffect } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, MapPin } from "lucide-react";
import L from "leaflet";
import { VAN_POSITION_RETENTION_DAYS, type TripPathDto } from "@pos/shared";
import { api } from "@/lib/api";
import { useI18n } from "@/i18n/i18n";
import { Alert, Badge, Card, PageHeader, Spinner } from "@/ui/layout";
import { MapBox, useLeafletMap } from "./VanMap";

/** A trip's path afterwards (or so far, if it is still open), from the saved positions. */
export function TripPathPage() {
  const { id = "" } = useParams();
  const { t, f, number, dateTime, dir } = useI18n();
  const path = useQuery({ queryKey: ["vans", "path", id], queryFn: () => api.get<TripPathDto>(`/vans/trips/${id}/path`) });
  const { ref, map } = useLeafletMap();

  useEffect(() => {
    if (!map || !path.data || path.data.points.length === 0) return;
    const pts = path.data.points.map(([lat, lng]) => [lat, lng] as L.LatLngTuple);
    const line = L.polyline(pts, { color: "#0f766e", weight: 4, opacity: 0.85 }).addTo(map);
    const start = L.circleMarker(pts[0]!, { radius: 7, color: "#fff", weight: 2, fillColor: "#15803d", fillOpacity: 1 }).addTo(map);
    const end = L.circleMarker(pts[pts.length - 1]!, { radius: 7, color: "#fff", weight: 2, fillColor: "#b91c1c", fillOpacity: 1 }).addTo(map);
    start.bindTooltip(t.vans.started);
    end.bindTooltip(path.data.trip.endedAt ? t.vans.ended : t.vans.stillOpen);
    map.fitBounds(line.getBounds(), { padding: [40, 40], maxZoom: 16 });
    return () => {
      line.remove();
      start.remove();
      end.remove();
    };
  }, [map, path.data, t]);

  const trip = path.data?.trip;
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;
  return (
    <>
      <PageHeader
        title={t.vans.pathTitle}
        subtitle={trip ? <><bdi>{trip.vanName}</bdi> · <bdi>{trip.employeeName}</bdi></> : undefined}
        actions={
          <Link to="/vans" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2">
            <Back className="size-4" />
            {t.vans.history}
          </Link>
        }
      />
      {path.isError && <Alert>{t.errors.not_found}</Alert>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <MapBox mapRef={ref} className="h-[60vh] min-h-80 lg:h-[calc(100vh-11rem)]" />
        {path.isPending ? (
          <Spinner />
        ) : trip ? (
          <Card className="flex h-fit flex-col gap-3 p-5 text-sm">
            <p className="flex items-center gap-1.5 text-ink">
              <MapPin className="size-4 text-ink-3" />
              <bdi>{trip.destination || t.vans.noDestination}</bdi>
            </p>
            <p className="text-ink-2">{t.vans.started}: {dateTime(trip.startedAt)}</p>
            <p className="text-ink-2">
              {t.vans.ended}: {trip.endedAt ? dateTime(trip.endedAt) : <Badge tone="ok">{t.vans.stillOpen}</Badge>}
            </p>
            {trip.endedByName && trip.endedByName !== trip.employeeName && <p className="text-ink-3">{f(t.vans.endedBy, { name: trip.endedByName })}</p>}
            <p className="text-ink-2">{path.data!.points.length ? f(t.vans.points, { n: number(path.data!.points.length) }) : t.vans.noPath}</p>
            <p className="text-xs text-ink-3">{f(t.vans.retention, { n: number(VAN_POSITION_RETENTION_DAYS) })}</p>
          </Card>
        ) : null}
      </div>
    </>
  );
}
