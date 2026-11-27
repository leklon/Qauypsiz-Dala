"use client";

import { useEffect, useRef, useState } from "react";
import type LType from "leaflet";
import { Report } from "@/types/report";
import { STATUS_META, URGENCY_META } from "@/lib/categories";
import { guessAlmatyArea } from "@/lib/geo";
import { Lang, UI_TEXT } from "@/lib/i18n";
import { Check, Loader2, LocateFixed, MapPin } from "lucide-react";

export interface PickedLocation {
  lat: number;
  lng: number;
  address: string;
  district?: string;
}

interface AlmatyMapProps {
  reports: Report[];
  selectedReportId: string | null;
  pickMode: boolean;
  visible: boolean;
  lang: Lang;
  draftCoords: PickedLocation | null;
  focusTarget: { lat: number; lng: number; zoom?: number; ts: number } | null;
  onSelectReport: (report: Report) => void;
  onConfirmLocation: (loc: PickedLocation) => void;
  onCancelPick: () => void;
}

const ALMATY_CENTER = { lat: 43.242, lng: 76.915 };

const CHECK_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface MarkerCluster {
  reports: Report[];
  lat: number;
  lng: number;
}

function buildScreenClusters(
  map: LType.Map,
  reports: Report[],
  radiusPx: number,
  selectedReportId: string | null
): MarkerCluster[] {
  const clusters: Array<{
    reports: Report[];
    x: number;
    y: number;
    sumLat: number;
    sumLng: number;
  }> = [];

  for (const report of reports) {
    const pt = map.latLngToLayerPoint([report.lat, report.lng]);

    // Never hide the currently selected marker inside a cluster
    if (report.id === selectedReportId) {
      clusters.push({
        reports: [report],
        x: pt.x,
        y: pt.y,
        sumLat: report.lat,
        sumLng: report.lng,
      });
      continue;
    }

    let matched = null;
    for (const c of clusters) {
      if (c.reports.length === 1 && c.reports[0].id === selectedReportId) {
        continue;
      }
      const dx = c.x - pt.x;
      const dy = c.y - pt.y;
      if (dx * dx + dy * dy <= radiusPx * radiusPx) {
        matched = c;
        break;
      }
    }

    if (matched) {
      const n = matched.reports.length;
      matched.reports.push(report);
      matched.sumLat += report.lat;
      matched.sumLng += report.lng;
      matched.x = (matched.x * n + pt.x) / (n + 1);
      matched.y = (matched.y * n + pt.y) / (n + 1);
    } else {
      clusters.push({
        reports: [report],
        x: pt.x,
        y: pt.y,
        sumLat: report.lat,
        sumLng: report.lng,
      });
    }
  }

  return clusters.map((c) => ({
    reports: c.reports,
    lat: c.sumLat / c.reports.length,
    lng: c.sumLng / c.reports.length,
  }));
}

export default function AlmatyMap({
  reports,
  selectedReportId,
  pickMode,
  visible,
  lang,
  draftCoords,
  focusTarget,
  onSelectReport,
  onConfirmLocation,
  onCancelPick,
}: AlmatyMapProps) {
  const t = UI_TEXT[lang];

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LType.Map | null>(null);
  const leafletRef = useRef<typeof LType | null>(null);
  const markersLayerRef = useRef<LType.LayerGroup | null>(null);
  const draftMarkerRef = useRef<LType.Marker | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [currentZoom, setCurrentZoom] = useState(12);

  // Center-pin picker state
  const [isMoving, setIsMoving] = useState(false);
  const [centerCoords, setCenterCoords] = useState<{ lat: number; lng: number }>(
    ALMATY_CENTER
  );
  const [liveAddress, setLiveAddress] = useState<string>("");
  const [liveDistrict, setLiveDistrict] = useState<string | undefined>(undefined);
  const [geocoding, setGeocoding] = useState(false);
  const [locating, setLocating] = useState(false);

  const pickModeRef = useRef(pickMode);
  const onSelectRef = useRef(onSelectReport);
  const geocodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const geocodeAbortRef = useRef<AbortController | null>(null);

  pickModeRef.current = pickMode;
  onSelectRef.current = onSelectReport;

  const scheduleGeocode = (lat: number, lng: number) => {
    setCenterCoords({ lat, lng });
    setLiveAddress(guessAlmatyArea(lat, lng));
    setLiveDistrict(undefined);
    setGeocoding(true);

    if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current);
    if (geocodeAbortRef.current) geocodeAbortRef.current.abort();

    geocodeTimerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      geocodeAbortRef.current = controller;
      try {
        const res = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`, {
          signal: controller.signal,
        });
        const data = await res.json();
        if (!controller.signal.aborted) {
          if (data?.address) setLiveAddress(data.address);
          if (data?.district) setLiveDistrict(data.district);
        }
      } catch {
        // aborted or fallback already shown
      } finally {
        if (!controller.signal.aborted) setGeocoding(false);
      }
    }, 300);
  };

  useEffect(() => {
    let mounted = true;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const L = (await import("leaflet")).default;
      if (!mounted || !containerRef.current) return;

      leafletRef.current = L;

      const map = L.map(containerRef.current, {
        center: [ALMATY_CENTER.lat, ALMATY_CENTER.lng],
        zoom: 12,
        zoomControl: false,
        attributionControl: false,
      });

      L.control.zoom({ position: "bottomright" }).addTo(map);

      L.tileLayer(
        "https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1&r=g&ts=online_hd",
        {
          subdomains: ["0", "1", "2", "3"],
          maxZoom: 18,
          maxNativeZoom: 18,
        }
      ).addTo(map);

      const layerGroup = L.layerGroup().addTo(map);
      markersLayerRef.current = layerGroup;
      mapRef.current = map;

      map.on("zoomend", () => {
        setCurrentZoom(map.getZoom());
      });

      map.on("movestart", () => {
        if (pickModeRef.current) setIsMoving(true);
      });

      map.on("moveend", () => {
        if (pickModeRef.current) {
          setIsMoving(false);
          const c = map.getCenter();
          scheduleGeocode(
            Number(c.lat.toFixed(6)),
            Number(c.lng.toFixed(6))
          );
        }
      });

      map.on("click", (e: LType.LeafletMouseEvent) => {
        if (pickModeRef.current) {
          map.panTo(e.latlng, { animate: true, duration: 0.35 });
        }
      });

      setCurrentZoom(map.getZoom());
      setMapReady(true);
    }

    initMap();

    return () => {
      mounted = false;
      setMapReady(false);
      if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current);
      if (geocodeAbortRef.current) geocodeAbortRef.current.abort();
      markersLayerRef.current = null;
      draftMarkerRef.current = null;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  // Trigger initial geocode when entering pickMode
  useEffect(() => {
    if (!pickMode || !mapRef.current) return;
    setIsMoving(false);
    const c = mapRef.current.getCenter();
    scheduleGeocode(Number(c.lat.toFixed(6)), Number(c.lng.toFixed(6)));
  }, [pickMode]);

  // Render clustered markers when zoomed out (zoom <= 13), individual pins when zoomed in
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!mapReady || !L || !map || !layer) return;

    layer.clearLayers();

    const shouldCluster = currentZoom <= 13 && !pickMode;
    const groups: MarkerCluster[] = shouldCluster
      ? buildScreenClusters(map, reports, 54, selectedReportId)
      : reports.map((r) => ({ reports: [r], lat: r.lat, lng: r.lng }));

    const locText = UI_TEXT[lang];

    for (const group of groups) {
      if (group.reports.length > 1) {
        const count = group.reports.length;
        const hasNew = group.reports.some((r) => r.status === "new");
        const hasInProgress = group.reports.some(
          (r) => r.status === "in_progress"
        );
        const bg = hasNew
          ? STATUS_META.new.color
          : hasInProgress
            ? STATUS_META.in_progress.color
            : STATUS_META.resolved.color;
        const fg = hasNew || !hasInProgress ? "#ffffff" : "#3c2a00";
        const size = count >= 10 ? 44 : count >= 5 ? 39 : 35;

        const clusterIcon = L.divIcon({
          className: "custom-pin",
          iconSize: [size + 10, size + 10],
          iconAnchor: [(size + 10) / 2, (size + 10) / 2],
          html: `
            <div style="
              width:${size + 10}px;
              height:${size + 10}px;
              border-radius:9999px;
              background:${bg}26;
              display:flex;
              align-items:center;
              justify-content:center;
            ">
              <div style="
                width:${size}px;
                height:${size}px;
                border-radius:9999px;
                background:${bg};
                color:${fg};
                border:2.5px solid #ffffff;
                box-shadow:0 3px 10px rgba(60,64,67,0.3);
                display:flex;
                align-items:center;
                justify-content:center;
                font-weight:800;
                font-size:13px;
                font-variant-numeric:tabular-nums;
              ">${count}</div>
            </div>
          `,
        });

        const clusterMarker = L.marker([group.lat, group.lng], {
          icon: clusterIcon,
        });
        clusterMarker.bindTooltip(
          `<div style="font-weight:700;font-size:12px;color:#202124;">${count} · ${escapeHtml(locText.clusterTooltip)}</div>`,
          { direction: "top", offset: [0, -(size / 2 + 4)] }
        );
        clusterMarker.on("click", () => {
          map.flyTo([group.lat, group.lng], Math.min(16, currentZoom + 2), {
            duration: 0.55,
          });
        });
        clusterMarker.addTo(layer);
        continue;
      }

      const report = group.reports[0];
      const st = STATUS_META[report.status];
      const urg = URGENCY_META[report.urgency];
      const isSelected = report.id === selectedReportId;
      const shouldPulse =
        report.status === "new" &&
        (report.urgency === "critical" || report.urgency === "high");
      const isResolved = report.status === "resolved";
      const pinPrefix = isResolved ? CHECK_SVG : urg.bangs || "!";

      const icon = L.divIcon({
        className: "custom-pin",
        iconSize: [72, 40],
        iconAnchor: [36, 38],
        html: `
          <div style="
            display:flex;
            flex-direction:column;
            align-items:center;
            opacity:${pickMode ? "0.4" : "1"};
            transform:${isSelected ? "scale(1.15) translateY(-2px)" : "scale(1)"};
            transition:transform 0.16s ease, opacity 0.2s ease;
          ">
            <div class="${shouldPulse && !pickMode ? "pin-pulse" : ""}" style="
              height:29px;
              padding:0 9px;
              border-radius:9999px;
              background:${st.color};
              color:${st.pinTextColor};
              border:2.5px solid #ffffff;
              box-shadow:${
                isSelected
                  ? "0 6px 18px rgba(32,33,36,0.34)"
                  : "0 2px 8px rgba(60,64,67,0.28)"
              };
              display:inline-flex;
              align-items:center;
              justify-content:center;
              gap:5px;
              font-weight:700;
              font-size:12px;
              font-variant-numeric:tabular-nums;
              line-height:1;
              white-space:nowrap;
            ">
              <span style="display:inline-flex;font-weight:800;letter-spacing:-0.4px;">${pinPrefix}</span>
              <span style="opacity:0.35;font-weight:400;">|</span>
              <span>${report.supports}</span>
            </div>
            <div style="
              width:0;
              height:0;
              border-left:5px solid transparent;
              border-right:5px solid transparent;
              border-top:6px solid ${st.color};
              margin-top:-1px;
            "></div>
          </div>
        `,
      });

      const marker = L.marker([report.lat, report.lng], {
        icon,
        zIndexOffset: isSelected ? 900 : 0,
      });

      if (!pickMode) {
        const safeTitle = escapeHtml(report.title);
        const safeStatus = escapeHtml(locText.statusBadge[report.status]);
        const safeUrgency = escapeHtml(
          locText.urgencyLabel[report.urgency].toLowerCase()
        );
        marker.bindTooltip(
          `<div style="font-weight:600;font-size:12px;max-width:225px;white-space:normal;color:#202124;">${safeTitle}</div>
           <div style="font-size:11px;color:#5f6368;margin-top:2px;">${safeStatus}${
             !isResolved
               ? ` · ${escapeHtml(locText.urgencyPrefix)} ${safeUrgency}`
               : ""
           } · ${escapeHtml(locText.supportsPrefix)} ${report.supports}</div>`,
          { direction: "top", offset: [0, -34] }
        );
      }

      marker.on("click", () => {
        if (!pickModeRef.current) {
          onSelectRef.current(report);
        }
      });

      marker.addTo(layer);
    }
  }, [mapReady, reports, selectedReportId, pickMode, currentZoom, lang]);

  // Render draft marker when modal is open
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!mapReady || !L || !map) return;

    if (draftMarkerRef.current) {
      draftMarkerRef.current.remove();
      draftMarkerRef.current = null;
    }

    if (draftCoords) {
      const icon = L.divIcon({
        className: "custom-pin",
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        html: `
          <div style="
            width:28px;
            height:28px;
            border-radius:9999px;
            background:#1a73e8;
            border:3px solid #ffffff;
            box-shadow:0 4px 14px rgba(26,115,232,0.45);
            display:flex;
            align-items:center;
            justify-content:center;
            color:#ffffff;
            font-size:14px;
            font-weight:700;
          ">•</div>
        `,
      });
      draftMarkerRef.current = L.marker([draftCoords.lat, draftCoords.lng], {
        icon,
      }).addTo(map);
    }
  }, [mapReady, draftCoords]);

  // Smooth flyTo when selecting a card from the feed
  useEffect(() => {
    if (!mapReady || !focusTarget || !mapRef.current) return;
    mapRef.current.flyTo(
      [focusTarget.lat, focusTarget.lng],
      focusTarget.zoom ? Math.min(18, Math.round(focusTarget.zoom)) : 16,
      { duration: 0.65 }
    );
  }, [mapReady, focusTarget]);

  // Recalculate map size when switching back to the map tab
  useEffect(() => {
    if (visible && mapRef.current) {
      const timer = setTimeout(() => {
        mapRef.current?.invalidateSize();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [visible]);

  const locateMe = () => {
    if (!navigator.geolocation) {
      mapRef.current?.flyTo([ALMATY_CENTER.lat, ALMATY_CENTER.lng], 13, {
        duration: 0.65,
      });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        mapRef.current?.flyTo([lat, lng], 16, { duration: 0.65 });
      },
      () => {
        setLocating(false);
        mapRef.current?.flyTo([ALMATY_CENTER.lat, ALMATY_CENTER.lng], 13, {
          duration: 0.65,
        });
      },
      { timeout: 6000 }
    );
  };

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />

      {/* Center-Pin Picker Overlay */}
      {pickMode && (
        <>
          <div className="pointer-events-none fixed inset-0 z-[415] flex items-center justify-center">
            <div className="relative flex flex-col items-center -mt-9">
              <div
                className={`flex flex-col items-center transition-transform duration-150 ease-out ${
                  isMoving ? "-translate-y-2.5 scale-105" : "translate-y-0 scale-100"
                }`}
              >
                <div className="w-11 h-11 rounded-full bg-[#1a73e8] text-white border-[3px] border-white shadow-xl flex items-center justify-center">
                  <MapPin className="w-5 h-5" />
                </div>
                <div className="w-0.5 h-3 bg-[#1a73e8] -mt-0.5 rounded-full" />
              </div>
              <div
                className={`rounded-full bg-[#202124]/25 blur-[2px] transition-all duration-150 ${
                  isMoving ? "w-2.5 h-1 opacity-40 mt-2" : "w-4 h-1.5 opacity-80 mt-0.5"
                }`}
              />
            </div>
          </div>

          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[450] w-[calc(100%-24px)] max-w-[430px]">
            <div className="gmaps-surface rounded-2xl p-3.5 space-y-3">
              <div className="flex items-start gap-2.5 px-1">
                <div className="w-8 h-8 rounded-full bg-[#e8f0fe] text-[#1a73e8] flex items-center justify-center shrink-0 mt-0.5">
                  {geocoding || isMoving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <MapPin className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium text-[#5f6368]">
                    {isMoving
                      ? t.moveMapHint
                      : liveDistrict || t.selectedPoint}
                  </p>
                  <p className="text-sm font-semibold text-[#202124] truncate mt-0.5">
                    {isMoving ? t.detectingAddress : liveAddress || "Алматы"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCancelPick}
                  className="btn-tactile px-4 py-2.5 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#3c4043] text-xs sm:text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/30"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={isMoving}
                  onClick={() =>
                    onConfirmLocation({
                      lat: centerCoords.lat,
                      lng: centerCoords.lng,
                      address:
                        liveAddress ||
                        guessAlmatyArea(centerCoords.lat, centerCoords.lng),
                      district: liveDistrict,
                    })
                  }
                  className="btn-tactile flex-1 py-2.5 px-4 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/40"
                >
                  <Check className="w-4 h-4" />
                  {t.confirmPoint}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Single Google Maps Locate Button directly above + / - controls */}
      <button
        type="button"
        onClick={locateMe}
        aria-label={t.locateMe}
        title={t.locateMe}
        className="btn-tactile absolute right-[12px] md:right-[14px] bottom-[174px] md:bottom-[108px] z-[400] w-[40px] h-[40px] rounded-[12px] bg-white hover:bg-[#f1f3f4] text-[#3c4043] hover:text-[#1a73e8] border border-[#dadce0] shadow-[0_1px_2px_rgba(60,64,67,0.26),0_1px_3px_1px_rgba(60,64,67,0.12)] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/40"
      >
        {locating ? (
          <Loader2 className="w-[18px] h-[18px] animate-spin text-[#1a73e8]" />
        ) : (
          <LocateFixed className="w-[18px] h-[18px]" />
        )}
      </button>
    </div>
  );
}
