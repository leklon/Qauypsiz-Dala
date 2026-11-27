"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AlmatyMap, { PickedLocation } from "@/components/AlmatyMap";
import ReportDrawer from "@/components/ReportDrawer";
import ReportModal from "@/components/ReportModal";
import AdminPanel from "@/components/AdminPanel";
import { Report, ReportStatus } from "@/types/report";
import { STATUS_META, URGENCY_META } from "@/lib/categories";
import { Lang, UI_TEXT } from "@/lib/i18n";
import {
  ArrowUpDown,
  ArrowUpRight,
  Check,
  ChevronLeft,
  List,
  Map as MapIcon,
  PanelLeftOpen,
  Plus,
  Search,
} from "lucide-react";

type ViewMode = "map" | "list" | "admin";
type SortMode = "priority" | "newest";

export default function HomePage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ViewMode>("map");
  const [lang, setLang] = useState<Lang>("ru");
  const [statusFilter, setStatusFilter] = useState<"all" | ReportStatus>("all");
  const [sortMode, setSortMode] = useState<SortMode>("priority");
  const [searchQuery, setSearchQuery] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    ts: number;
  } | null>(null);
  const [pickMode, setPickMode] = useState(false);
  const [pickedLocation, setPickedLocation] = useState<PickedLocation | null>(
    null
  );
  const [supportedIds, setSupportedIds] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const deepLinkAppliedRef = useRef(false);

  const t = UI_TEXT[lang];

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    try {
      const savedVotes = localStorage.getItem("qauypsiz_dala_supported");
      if (savedVotes) setSupportedIds(JSON.parse(savedVotes));
      const savedLang = localStorage.getItem("qauypsiz_dala_lang");
      if (savedLang === "kk" || savedLang === "ru") setLang(savedLang);
    } catch {
      // ignore
    }

    fetch("/api/reports")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.reports)) {
          setReports(data.reports);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  // Open shared report link (?report=<id>) automatically on first load
  useEffect(() => {
    if (deepLinkAppliedRef.current || reports.length === 0) return;
    deepLinkAppliedRef.current = true;
    try {
      const params = new URLSearchParams(window.location.search);
      const targetId = params.get("report");
      if (targetId) {
        const found = reports.find((r) => r.id === targetId);
        if (found) {
          setSelectedReport(found);
          setFocusTarget({
            lat: found.lat,
            lng: found.lng,
            zoom: 16,
            ts: Date.now(),
          });
        }
      }
    } catch {
      // ignore
    }
  }, [reports]);

  // Keep URL cleanly synced with currently selected report for effortless sharing
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (selectedReport) {
        url.searchParams.set("report", selectedReport.id);
      } else {
        url.searchParams.delete("report");
      }
      window.history.replaceState({}, "", url.toString());
    } catch {
      // ignore
    }
  }, [selectedReport]);

  const switchLang = (next: Lang) => {
    setLang(next);
    try {
      localStorage.setItem("qauypsiz_dala_lang", next);
    } catch {
      // ignore
    }
  };

  const stats = useMemo(() => {
    return {
      newCount: reports.filter((r) => r.status === "new").length,
      inProgress: reports.filter((r) => r.status === "in_progress").length,
      resolved: reports.filter((r) => r.status === "resolved").length,
    };
  }, [reports]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = reports.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (
        q &&
        !r.title.toLowerCase().includes(q) &&
        !r.address.toLowerCase().includes(q) &&
        !r.description.toLowerCase().includes(q) &&
        !r.authority.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === "newest") {
        return (
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      }
      // Priority sort: active issues first -> urgency rank -> supports count
      const aResolved = a.status === "resolved" ? 1 : 0;
      const bResolved = b.status === "resolved" ? 1 : 0;
      if (aResolved !== bResolved) return aResolved - bResolved;

      const scoreA = URGENCY_META[a.urgency].rank * 120 + a.supports;
      const scoreB = URGENCY_META[b.urgency].rank * 120 + b.supports;
      return scoreB - scoreA;
    });
  }, [reports, statusFilter, searchQuery, sortMode]);

  const handleToggleSupport = async (id: string) => {
    const already = supportedIds.includes(id);
    const res = await fetch(`/api/reports/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: already ? "unsupport" : "support" }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      if (errData?.error) showToast(errData.error);
      return;
    }
    const data = await res.json();
    const updated: Report = data.report;

    setReports((prev) => prev.map((r) => (r.id === id ? updated : r)));
    if (selectedReport?.id === id) setSelectedReport(updated);

    const nextIds = already
      ? supportedIds.filter((x) => x !== id)
      : [...supportedIds, id];
    setSupportedIds(nextIds);
    try {
      localStorage.setItem("qauypsiz_dala_supported", JSON.stringify(nextIds));
    } catch {
      // ignore
    }
  };

  const handleUpdateStatus = async (
    id: string,
    status: ReportStatus,
    officialComment: string,
    resolutionPhotoDataUrl?: string | null
  ): Promise<boolean> => {
    const res = await fetch(`/api/reports/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "status",
        status,
        officialComment,
        resolutionPhotoDataUrl,
      }),
    });
    if (res.status === 401) return false;
    if (!res.ok) return true;
    const data = await res.json();
    const updated: Report = data.report;
    setReports((prev) => prev.map((r) => (r.id === id ? updated : r)));
    if (selectedReport?.id === id) setSelectedReport(updated);
    showToast(`${t.toastStatusUpdated} «${t.statusBadge[status]}»`);
    return true;
  };

  const startReportFlow = () => {
    setView("map");
    setSelectedReport(null);
    setPickMode(true);
  };

  const handleConfirmLocation = (loc: PickedLocation) => {
    setPickMode(false);
    setPickedLocation(loc);
  };

  const handleSelectFromFeed = (report: Report) => {
    setView("map");
    setFocusTarget({
      lat: report.lat,
      lng: report.lng,
      zoom: 16,
      ts: Date.now(),
    });
    setSelectedReport(report);
  };

  const handleCreated = (newReport: Report) => {
    setReports((prev) => [newReport, ...prev]);
    setPickedLocation(null);
    setFocusTarget({
      lat: newReport.lat,
      lng: newReport.lng,
      zoom: 16,
      ts: Date.now(),
    });
    setSelectedReport(newReport);
    showToast(`${t.toastRoutedTo} ${newReport.authority}`);
  };

  const handleMerged = (updatedReport: Report) => {
    setReports((prev) =>
      prev.map((r) => (r.id === updatedReport.id ? updatedReport : r))
    );
    setPickedLocation(null);
    setFocusTarget({
      lat: updatedReport.lat,
      lng: updatedReport.lng,
      zoom: 16,
      ts: Date.now(),
    });
    setSelectedReport(updatedReport);
    showToast(t.toastMerged);
  };

  return (
    <div className="h-[100dvh] w-screen relative overflow-hidden bg-[#f8f9fa] flex flex-col">
      {/* Compact Google Maps Floating Top Bar */}
      <header className="fixed top-3 left-3 right-3 z-[460] pointer-events-none">
        <div className="w-full flex items-center justify-between gap-2">
          {/* Clean Compact Brand Pill */}
          <button
            type="button"
            onClick={() => setView("map")}
            className="pointer-events-auto btn-tactile gmaps-surface rounded-full px-4 py-2 flex items-center min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/35"
          >
            <span className="text-[15px] font-bold tracking-tight text-[#202124] whitespace-nowrap">
              Qauypsiz <span className="text-[#1a73e8]">Dala</span>
            </span>
          </button>

          {/* Right Controls: Compact ҚАЗ / РУС Switch + Primary CTA */}
          <div className="pointer-events-auto flex items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Выбор языка"
              className="gmaps-surface rounded-full p-0.5 flex items-center text-[11px] font-bold"
            >
              <button
                type="button"
                onClick={() => switchLang("kk")}
                className={`px-2.5 py-1.5 rounded-full transition ${
                  lang === "kk"
                    ? "bg-[#e8f0fe] text-[#1967d2]"
                    : "text-[#5f6368] hover:text-[#202124]"
                }`}
              >
                ҚАЗ
              </button>
              <button
                type="button"
                onClick={() => switchLang("ru")}
                className={`px-2.5 py-1.5 rounded-full transition ${
                  lang === "ru"
                    ? "bg-[#e8f0fe] text-[#1967d2]"
                    : "text-[#5f6368] hover:text-[#202124]"
                }`}
              >
                РУС
              </button>
            </div>

            {!pickMode && view !== "admin" && (
              <button
                type="button"
                onClick={startReportFlow}
                className="btn-tactile bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs sm:text-sm font-semibold px-4 py-2 rounded-full flex items-center gap-1.5 shadow-[0_1px_3px_rgba(26,115,232,0.4),0_4px_10px_rgba(26,115,232,0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/40 shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t.reportBtn}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Viewport */}
      <main className="flex-1 relative overflow-hidden">
        {/* Fullscreen Map Layer */}
        <div
          className={`w-full h-full relative ${view === "map" ? "block" : "hidden"}`}
        >
          <AlmatyMap
            reports={filteredReports}
            selectedReportId={selectedReport?.id || null}
            pickMode={pickMode}
            visible={view === "map"}
            lang={lang}
            draftCoords={pickedLocation}
            focusTarget={focusTarget}
            onSelectReport={(r) => setSelectedReport(r)}
            onConfirmLocation={handleConfirmLocation}
            onCancelPick={() => setPickMode(false)}
          />

          {/* Mobile compact status filter chips */}
          {!pickMode && (
            <div className="md:hidden absolute top-[62px] left-3 right-3 z-[410] flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
              {(
                [
                  { key: "all", label: `${t.statusAll} (${reports.length})` },
                  { key: "new", label: `${t.statusNew} (${stats.newCount})` },
                  {
                    key: "in_progress",
                    label: `${t.statusInProgress} (${stats.inProgress})`,
                  },
                  {
                    key: "resolved",
                    label: `${t.statusResolved} (${stats.resolved})`,
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setStatusFilter(item.key)}
                  className={`btn-tactile px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 border tabular-nums shadow-sm ${
                    statusFilter === item.key
                      ? item.key === "new"
                        ? "bg-[#d93025] text-white border-[#d93025]"
                        : item.key === "in_progress"
                          ? "bg-[#fbbc04] text-[#3c2a00] border-[#f9ab00]"
                          : item.key === "resolved"
                            ? "bg-[#1e8e3e] text-white border-[#1e8e3e]"
                            : "bg-[#1a73e8] text-white border-[#1a73e8]"
                      : "bg-white text-[#3c4043] border-[#dadce0]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {/* Desktop Google Maps Style Floating Left Panel */}
          {!pickMode &&
            (sidebarOpen ? (
              <aside className="hidden md:flex flex-col absolute top-[64px] left-3 bottom-4 w-[356px] z-[420] gmaps-surface rounded-[20px] overflow-hidden">
                {/* Search + Status Filters + Sort */}
                <div className="p-3 border-b border-[#e8eaed] space-y-2.5 bg-white">
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-[#5f6368] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={t.searchPlaceholder}
                        className="w-full bg-[#f1f3f4] hover:bg-[#e8eaed]/80 focus:bg-white border border-transparent focus:border-[#1a73e8] rounded-full pl-9 pr-3.5 py-2 text-xs text-[#202124] placeholder:text-[#5f6368] focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/20 transition"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setSidebarOpen(false)}
                      className="btn-tactile p-2 rounded-full hover:bg-[#f1f3f4] text-[#5f6368] hover:text-[#202124]"
                      aria-label={t.collapsePanel}
                      title={t.collapsePanel}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Traffic-light status tabs */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setStatusFilter(statusFilter === "new" ? "all" : "new")
                      }
                      className={`btn-tactile rounded-xl px-2.5 py-2 text-left border ${
                        statusFilter === "new"
                          ? "bg-[#d93025] text-white border-[#d93025]"
                          : "bg-[#f8f9fa] hover:bg-[#f1f3f4] border-[#e8eaed] text-[#202124]"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-medium opacity-90">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            statusFilter === "new" ? "bg-white" : "bg-[#d93025]"
                          }`}
                        />
                        {t.statusNew}
                      </div>
                      <div className="text-base font-bold tabular-nums leading-tight mt-0.5">
                        {stats.newCount}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setStatusFilter(
                          statusFilter === "in_progress" ? "all" : "in_progress"
                        )
                      }
                      className={`btn-tactile rounded-xl px-2.5 py-2 text-left border ${
                        statusFilter === "in_progress"
                          ? "bg-[#fbbc04] text-[#3c2a00] border-[#f9ab00]"
                          : "bg-[#f8f9fa] hover:bg-[#f1f3f4] border-[#e8eaed] text-[#202124]"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-medium opacity-90">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            statusFilter === "in_progress"
                              ? "bg-[#3c2a00]"
                              : "bg-[#f9ab00]"
                          }`}
                        />
                        {t.statusInProgress}
                      </div>
                      <div className="text-base font-bold tabular-nums leading-tight mt-0.5">
                        {stats.inProgress}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setStatusFilter(
                          statusFilter === "resolved" ? "all" : "resolved"
                        )
                      }
                      className={`btn-tactile rounded-xl px-2.5 py-2 text-left border ${
                        statusFilter === "resolved"
                          ? "bg-[#1e8e3e] text-white border-[#1e8e3e]"
                          : "bg-[#f8f9fa] hover:bg-[#f1f3f4] border-[#e8eaed] text-[#202124]"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-medium opacity-90">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            statusFilter === "resolved"
                              ? "bg-white"
                              : "bg-[#1e8e3e]"
                          }`}
                        />
                        {t.statusResolved}
                      </div>
                      <div className="text-base font-bold tabular-nums leading-tight mt-0.5">
                        {stats.resolved}
                      </div>
                    </button>
                  </div>

                  {/* Clean Priority / Newest sort toggle */}
                  <div className="flex items-center justify-between pt-0.5">
                    <span className="text-[11px] text-[#80868b] inline-flex items-center gap-1">
                      <ArrowUpDown className="w-3 h-3" />
                    </span>
                    <div className="inline-flex bg-[#f1f3f4] rounded-full p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setSortMode("priority")}
                        className={`px-2.5 py-1 rounded-full transition ${
                          sortMode === "priority"
                            ? "bg-white text-[#1a73e8] shadow-sm"
                            : "text-[#5f6368] hover:text-[#202124]"
                        }`}
                      >
                        {t.sortPriority}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSortMode("newest")}
                        className={`px-2.5 py-1 rounded-full transition ${
                          sortMode === "newest"
                            ? "bg-white text-[#1a73e8] shadow-sm"
                            : "text-[#5f6368] hover:text-[#202124]"
                        }`}
                      >
                        {t.sortNewest}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Hairline-divided Feed List */}
                <div className="flex-1 overflow-y-auto divide-y divide-[#e8eaed] bg-white no-scrollbar">
                  {loading ? (
                    <div className="p-4 space-y-4">
                      {[1, 2, 3, 4].map((i) => (
                        <div key={i} className="animate-pulse space-y-2">
                          <div className="h-3 w-24 bg-[#e8eaed] rounded-full" />
                          <div className="h-4 w-full bg-[#f1f3f4] rounded-lg" />
                          <div className="h-3 w-2/3 bg-[#f1f3f4] rounded-lg" />
                        </div>
                      ))}
                    </div>
                  ) : filteredReports.length === 0 ? (
                    <div className="text-center py-12 px-5">
                      <p className="text-sm font-semibold text-[#202124]">
                        {t.emptyTitle}
                      </p>
                      <p className="text-xs text-[#5f6368] mt-1">
                        {t.emptyHint}
                      </p>
                    </div>
                  ) : (
                    filteredReports.map((report) => {
                      const st = STATUS_META[report.status];
                      const urg = URGENCY_META[report.urgency];
                      const isSelected = selectedReport?.id === report.id;
                      const isResolved = report.status === "resolved";

                      return (
                        <div
                          key={report.id}
                          onClick={() => handleSelectFromFeed(report)}
                          className={`px-4 py-3.5 cursor-pointer transition ${
                            isSelected
                              ? "bg-[#e8f0fe]/65"
                              : "hover:bg-[#f8f9fa]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border inline-flex items-center gap-1.5 shrink-0 ${st.badgeClass}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`}
                              />
                              {t.statusBadge[report.status]}
                            </span>

                            {isResolved ? (
                              <span className="text-[11px] font-semibold text-[#137333] inline-flex items-center gap-1 shrink-0">
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span
                                title={`${t.urgencyPrefix} ${t.urgencyLabel[report.urgency]}`}
                                className={`text-xs font-extrabold px-2 py-0.5 rounded-full shrink-0 tracking-tight ${urg.badgeClass}`}
                              >
                                {urg.bangs || "!"}
                              </span>
                            )}
                          </div>

                          <h3 className="text-[13.5px] font-semibold text-[#202124] leading-snug line-clamp-2">
                            {report.title}
                          </h3>

                          <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#5f6368]">
                            <span className="truncate">{report.address}</span>
                            <span className="text-[11px] text-[#80868b] tabular-nums shrink-0">
                              {t.supportsPrefix} {report.supports}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Quiet Footer Portal Entry for City Services */}
                <div className="px-4 py-2.5 border-t border-[#e8eaed] bg-[#f8f9fa] flex items-center justify-between">
                  <span className="text-[11px] text-[#5f6368]">
                    {t.totalOnMap}{" "}
                    <strong className="text-[#202124] tabular-nums">
                      {reports.length}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setView("admin")}
                    className="btn-tactile text-[11.5px] font-semibold text-[#1a73e8] hover:text-[#1557b0] inline-flex items-center gap-1"
                  >
                    <span>{t.serviceEntry}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </aside>
            ) : (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="btn-tactile hidden md:flex items-center gap-2 absolute top-[64px] left-3 z-[420] gmaps-surface hover:bg-[#f8f9fa] text-[#202124] rounded-full px-3.5 py-2 text-xs font-semibold tabular-nums"
              >
                <PanelLeftOpen className="w-4 h-4 text-[#1a73e8]" />
                <span>
                  {t.feedBtn} ({filteredReports.length})
                </span>
              </button>
            ))}
        </div>

        {/* Mobile List View */}
        {view === "list" && (
          <div className="h-full overflow-y-auto px-4 pt-20 pb-24">
            <div className="max-w-2xl mx-auto space-y-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#5f6368] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    className="w-full bg-white border border-[#dadce0] rounded-full pl-10 pr-4 py-2.5 text-sm text-[#202124] focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/25 focus:border-[#1a73e8]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSortMode((m) => (m === "priority" ? "newest" : "priority"))
                  }
                  className="btn-tactile bg-white border border-[#dadce0] rounded-full px-3 py-2.5 text-xs font-semibold text-[#1a73e8] inline-flex items-center gap-1 shrink-0"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>
                    {sortMode === "priority" ? t.sortPriority : t.sortNewest}
                  </span>
                </button>
              </div>

              <div className="bg-white rounded-2xl border border-[#dadce0] divide-y divide-[#e8eaed] overflow-hidden">
                {loading ? (
                  <div className="p-4 space-y-4">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="animate-pulse space-y-2">
                        <div className="h-3 w-24 bg-[#e8eaed] rounded-full" />
                        <div className="h-4 w-full bg-[#f1f3f4] rounded-lg" />
                      </div>
                    ))}
                  </div>
                ) : filteredReports.length === 0 ? (
                  <p className="text-sm text-[#5f6368] text-center py-10">
                    {t.emptyTitle}
                  </p>
                ) : (
                  filteredReports.map((report) => {
                    const st = STATUS_META[report.status];
                    const urg = URGENCY_META[report.urgency];
                    const isResolved = report.status === "resolved";

                    return (
                      <div
                        key={report.id}
                        onClick={() => handleSelectFromFeed(report)}
                        className="p-4 cursor-pointer hover:bg-[#f8f9fa] transition space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 ${st.badgeClass}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`}
                            />
                            {t.statusBadge[report.status]}
                          </span>
                          {isResolved ? (
                            <span className="text-xs font-semibold text-[#137333] inline-flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          ) : (
                            <span
                              className={`text-xs font-extrabold px-2 py-0.5 rounded-full ${urg.badgeClass}`}
                            >
                              {urg.bangs || "!"} {t.urgencyLabel[report.urgency]}
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm font-semibold text-[#202124]">
                          {report.title}
                        </h3>
                        <div className="flex items-center justify-between gap-2 text-xs text-[#5f6368]">
                          <span className="truncate">{report.address}</span>
                          <span className="text-[11px] text-[#80868b] tabular-nums shrink-0">
                            {t.supportsPrefix} {report.supports}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Quiet Service Portal Entry at the bottom of mobile list */}
              <div className="pt-2 pb-2 flex items-center justify-between px-1">
                <span className="text-xs text-[#5f6368]">
                  {t.totalOnMap}{" "}
                  <strong className="text-[#202124] tabular-nums">
                    {reports.length}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setView("admin")}
                  className="btn-tactile text-xs font-semibold text-[#1a73e8] hover:text-[#1557b0] inline-flex items-center gap-1"
                >
                  <span>{t.serviceEntry}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Authority Dashboard View */}
        {view === "admin" && (
          <div className="h-full overflow-y-auto">
            <AdminPanel
              reports={reports}
              lang={lang}
              onBackToMap={() => setView("map")}
              onUpdateStatus={handleUpdateStatus}
            />
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation (Clean 2-tab resident pill: Map | List) */}
      {!pickMode && view !== "admin" && (
        <nav className="md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-[460] gmaps-surface rounded-full p-1 grid grid-cols-2 gap-1 w-[224px]">
          <button
            type="button"
            onClick={() => setView("map")}
            className={`btn-tactile py-2 px-4 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 ${
              view === "map"
                ? "bg-[#e8f0fe] text-[#1967d2]"
                : "text-[#5f6368]"
            }`}
          >
            <MapIcon className="w-4 h-4" /> {t.mapTab}
          </button>
          <button
            type="button"
            onClick={() => setView("list")}
            className={`btn-tactile py-2 px-4 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 ${
              view === "list"
                ? "bg-[#e8f0fe] text-[#1967d2]"
                : "text-[#5f6368]"
            }`}
          >
            <List className="w-4 h-4" /> {t.listTab}
          </button>
        </nav>
      )}

      {/* Toast notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[700] bg-[#202124] text-white text-xs sm:text-sm font-medium px-4 py-2.5 rounded-full shadow-xl max-w-[92%] text-center">
          {toast}
        </div>
      )}

      {/* Drawers & Modals */}
      <ReportDrawer
        report={selectedReport}
        supported={
          selectedReport ? supportedIds.includes(selectedReport.id) : false
        }
        lang={lang}
        onClose={() => setSelectedReport(null)}
        onToggleSupport={handleToggleSupport}
        onNotify={showToast}
      />

      <ReportModal
        location={pickedLocation}
        lang={lang}
        onClose={() => setPickedLocation(null)}
        onCreated={handleCreated}
        onMerged={handleMerged}
      />
    </div>
  );
}
