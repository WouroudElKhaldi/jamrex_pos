import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { cn } from "@/lib/cn";

/** Akkar, around Miniyeh and Bebnine: where the map opens before any van has a position. */
export const HOME: L.LatLngTuple = [34.49, 35.99];

/**
 * A Leaflet map on OpenStreetMap tiles (free, no key; the attribution is required by OSM).
 * The map is always LTR inside, even on an Arabic page: map controls and tiles don't mirror.
 */
export function useLeafletMap(): { ref: React.RefObject<HTMLDivElement | null>; map: L.Map | null } {
  const ref = useRef<HTMLDivElement | null>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const m = L.map(ref.current, { center: HOME, zoom: 11, zoomControl: true, attributionControl: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      // OSM refuses tile requests with no Referer, and the app's own policy (same-origin) sends none.
      // Only the tiles get this looser rule: OSM sees our origin, never the page path.
      referrerPolicy: "strict-origin-when-cross-origin",
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(m);
    m.attributionControl.setPrefix(false);
    setMap(m);
    // the container can change size with the layout (sidebar, list); keep tiles filling it
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      m.remove();
      setMap(null);
    };
  }, []);
  return { ref, map };
}

export function MapBox({ mapRef, className }: { mapRef: React.RefObject<HTMLDivElement | null>; className?: string }) {
  return <div ref={mapRef} dir="ltr" className={cn("z-0 overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface-2", className)} />;
}

/** The van marker: a round badge with the van's name, coloured live or stale. */
export function vanIcon(label: string, stale: boolean): L.DivIcon {
  const el = document.createElement("div");
  el.className = cn(
    "absolute -translate-x-1/2 -translate-y-1/2 flex h-7 min-w-7 items-center justify-center whitespace-nowrap rounded-full border-2 border-white px-2 text-xs font-semibold text-white shadow-md",
    stale ? "bg-slate-500" : "bg-brand",
  );
  el.dir = "auto"; // the map is LTR inside; an Arabic name must still read right to left
  el.textContent = label; // text, never HTML: van names are typed by staff
  // a zero-size anchor at the position; the badge centres itself on it whatever its width
  return L.divIcon({ html: el, className: "", iconSize: [0, 0], iconAnchor: [0, 0] });
}
