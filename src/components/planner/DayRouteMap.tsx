"use client";

import { useEffect, useRef, useState } from "react";
import type { HydratedStop } from "@/lib/schemas/hydrated-itinerary";

interface DayRouteMapProps {
  dayNumber: number;
  stops: HydratedStop[];
  selectedStopId: string | null;
  onSelectStop: (stopId: string) => void;
}

interface GoogleMapsNamespace {
  Map: new (
    el: HTMLElement,
    opts: Record<string, unknown>
  ) => {
    fitBounds: (bounds: unknown, padding?: number) => void;
    panTo: (pos: { lat: number; lng: number }) => void;
  };
  Marker: new (opts: Record<string, unknown>) => {
    setMap: (map: unknown) => void;
    setLabel: (label: unknown) => void;
    addListener: (event: string, cb: () => void) => void;
  };
  Polyline: new (opts: Record<string, unknown>) => {
    setMap: (map: unknown) => void;
  };
  LatLngBounds: new () => {
    extend: (pos: { lat: number; lng: number }) => void;
  };
}

let mapsScriptPromise: Promise<GoogleMapsNamespace> | null = null;

function loadGoogleMapsJs(apiKey: string): Promise<GoogleMapsNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Map requires browser window"));
  }

  const existing = (window as unknown as { google?: { maps?: GoogleMapsNamespace } })
    .google?.maps;
  if (existing?.Map) {
    return Promise.resolve(existing);
  }

  if (mapsScriptPromise) {
    return mapsScriptPromise;
  }

  mapsScriptPromise = new Promise<GoogleMapsNamespace>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const loaded = (
        window as unknown as { google?: { maps?: GoogleMapsNamespace } }
      ).google?.maps;
      if (loaded?.Map) {
        resolve(loaded);
      } else {
        reject(new Error("Google Maps JS loaded without Map constructor"));
      }
    };
    script.onerror = () => {
      mapsScriptPromise = null;
      reject(new Error("Failed to load Google Maps JavaScript API"));
    };
    document.head.appendChild(script);
  });

  return mapsScriptPromise;
}

export function DayRouteMap({
  dayNumber,
  stops,
  selectedStopId,
  onSelectStop,
}: DayRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<{
    fitBounds: (bounds: unknown, padding?: number) => void;
    panTo: (pos: { lat: number; lng: number }) => void;
  } | null>(null);
  const markersRef = useRef<
    Array<{
      stopId: string;
      setLabel: (label: unknown) => void;
      setMap: (map: unknown) => void;
    }>
  >([]);
  const polylineRef = useRef<{ setMap: (map: unknown) => void } | null>(null);

  const [mapError, setMapError] = useState<string | null>(null);

  const pinnedStops = stops.filter(
    (s): s is HydratedStop & {
      place: NonNullable<HydratedStop["place"]> & {
        location: { lat: number; lng: number };
      };
    } =>
      Boolean(s.place?.location) &&
      typeof s.place?.location?.lat === "number" &&
      typeof s.place?.location?.lng === "number"
  );

  const selectedStop =
    pinnedStops.find((s) => s.id === selectedStopId) ?? pinnedStops[0] ?? null;

  const jsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_JS_KEY;

  useEffect(() => {
    if (!jsKey) {
      setMapError("Set NEXT_PUBLIC_GOOGLE_MAPS_JS_KEY to display the interactive map.");
      return;
    }
    if (!containerRef.current || pinnedStops.length === 0) return;

    let cancelled = false;

    loadGoogleMapsJs(jsKey)
      .then((maps) => {
        if (cancelled || !containerRef.current) return;
        setMapError(null);

        markersRef.current.forEach((m) => m.setMap(null));
        markersRef.current = [];
        if (polylineRef.current) {
          polylineRef.current.setMap(null);
          polylineRef.current = null;
        }

        const firstLoc = pinnedStops[0]!.place.location;
        const map = new maps.Map(containerRef.current, {
          center: { lat: firstLoc.lat, lng: firstLoc.lng },
          zoom: 13,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        mapRef.current = map;

        const bounds = new maps.LatLngBounds();
        const path: Array<{ lat: number; lng: number }> = [];

        pinnedStops.forEach((stop, idx) => {
          const pos = {
            lat: stop.place.location.lat,
            lng: stop.place.location.lng,
          };
          path.push(pos);
          bounds.extend(pos);

          const isSelected = stop.id === selectedStopId;
          const marker = new maps.Marker({
            position: pos,
            map,
            title: `${idx + 1}. ${stop.title}`,
            label: {
              text: String(idx + 1),
              color: "#0B0D10",
              fontWeight: "700",
              fontSize: "12px",
            },
            zIndex: isSelected ? 50 : idx + 1,
          });

          marker.addListener("click", () => {
            onSelectStop(stop.id);
          });

          markersRef.current.push({
            stopId: stop.id,
            setLabel: marker.setLabel.bind(marker),
            setMap: marker.setMap.bind(marker),
          });
        });

        if (path.length >= 2) {
          const line = new maps.Polyline({
            path,
            geodesic: true,
            strokeColor: "#38BDF8",
            strokeOpacity: 0.9,
            strokeWeight: 4,
            map,
          });
          polylineRef.current = { setMap: line.setMap.bind(line) };
        }

        if (pinnedStops.length > 1) {
          map.fitBounds(bounds, 48);
        } else {
          map.panTo(firstLoc);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setMapError(
            err instanceof Error ? err.message : "Unable to load interactive map"
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [jsKey, pinnedStops, selectedStopId, onSelectStop]);

  useEffect(() => {
    if (!selectedStop || !mapRef.current) return;
    mapRef.current.panTo({
      lat: selectedStop.place.location.lat,
      lng: selectedStop.place.location.lng,
    });
  }, [selectedStop]);

  return (
    <div className="rounded-2xl border border-white/10 bg-[#13171E] p-4 shadow-xl shadow-black/20">
      <div className="flex items-center justify-between gap-2 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[#F8FAFC]">
            Day {dayNumber} Route Map
          </h3>
          <p className="text-xs text-[#94A3B8]">
            {pinnedStops.length} verified{" "}
            {pinnedStops.length === 1 ? "pin" : "pins"}
          </p>
        </div>
      </div>

      {mapError ? (
        <div className="rounded-xl border border-white/10 bg-[#0B0D10] p-4 text-xs text-[#94A3B8]">
          {mapError}
        </div>
      ) : (
        <div
          ref={containerRef}
          className="h-72 w-full overflow-hidden rounded-xl border border-white/10 bg-[#0B0D10]"
        />
      )}

      {selectedStop && (
        <div className="mt-3 rounded-xl border border-sky-400/30 bg-[#1A202B] p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#F8FAFC]">
              {selectedStop.title}
            </span>
            {typeof selectedStop.place?.rating === "number" && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300">
                ★ {selectedStop.place.rating.toFixed(1)}
              </span>
            )}
          </div>
          {selectedStop.place?.formattedAddress && (
            <p className="mt-1 text-[#94A3B8]">
              {selectedStop.place.formattedAddress}
            </p>
          )}
        </div>
      )}
    </div>
  );
}