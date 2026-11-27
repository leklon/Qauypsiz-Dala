"use client";

import { useEffect, useState } from "react";
import { Report, ReportStatus } from "@/types/report";
import { STATUS_META, URGENCY_META } from "@/lib/categories";
import { Lang, UI_TEXT } from "@/lib/i18n";
import { compressImageFile } from "@/lib/imageCompress";
import {
  ArrowLeft,
  Camera,
  Check,
  Loader2,
  Lock,
  LogOut,
  Save,
  Search,
  ThumbsUp,
  X,
} from "lucide-react";

interface AdminPanelProps {
  reports: Report[];
  lang: Lang;
  onBackToMap: () => void;
  onUpdateStatus: (
    id: string,
    status: ReportStatus,
    officialComment: string,
    resolutionPhotoDataUrl?: string | null
  ) => Promise<boolean>;
}

interface DraftState {
  status: ReportStatus;
  comment: string;
  resolutionPhoto?: string | null;
}

export default function AdminPanel({
  reports,
  lang,
  onBackToMap,
  onUpdateStatus,
}: AdminPanelProps) {
  const t = UI_TEXT[lang];

  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [pin, setPin] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [statusFilter, setStatusFilter] = useState<"all" | ReportStatus>("all");
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/auth")
      .then((r) => r.json())
      .then((data) => setAuthenticated(Boolean(data?.authenticated)))
      .catch(() => setAuthenticated(false))
      .finally(() => setAuthChecked(true));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) {
      setAuthError("Введите PIN-код.");
      return;
    }
    setAuthError(null);
    setLoggingIn(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Неверный PIN-код.");
        return;
      }
      setAuthenticated(true);
      setPin("");
    } catch {
      setAuthError("Ошибка сети при проверке PIN-кода.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
  };

  const stats = {
    total: reports.length,
    newCount: reports.filter((r) => r.status === "new").length,
    inProgress: reports.filter((r) => r.status === "in_progress").length,
    resolved: reports.filter((r) => r.status === "resolved").length,
    supports: reports.reduce((acc, r) => acc + r.supports, 0),
  };

  const filtered = reports.filter((r) => {
    if (statusFilter !== "all" && r.status !== statusFilter) return false;
    const q = query.trim().toLowerCase();
    if (
      q &&
      !r.title.toLowerCase().includes(q) &&
      !r.address.toLowerCase().includes(q) &&
      !r.authority.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  const getDraft = (report: Report): DraftState =>
    drafts[report.id] || {
      status: report.status,
      comment: report.officialComment || "",
      resolutionPhoto: report.resolutionPhotoDataUrl,
    };

  const setDraft = (report: Report, patch: Partial<DraftState>) => {
    const cur = getDraft(report);
    setDrafts((prev) => ({
      ...prev,
      [report.id]: { ...cur, ...patch },
    }));
  };

  const handleResultPhoto = async (
    report: Report,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1080, 0.78);
      setDraft(report, { resolutionPhoto: compressed });
    } finally {
      e.target.value = "";
    }
  };

  const handleSave = async (report: Report) => {
    const draft = getDraft(report);
    setSavingId(report.id);
    try {
      const ok = await onUpdateStatus(
        report.id,
        draft.status,
        draft.comment,
        draft.resolutionPhoto
      );
      if (!ok) {
        setAuthenticated(false);
        setAuthError(t.sessionExpired);
        return;
      }
      setSavedId(report.id);
      setTimeout(() => setSavedId(null), 1800);
    } finally {
      setSavingId(null);
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-full bg-[#f8f9fa] flex items-center justify-center px-4">
        <Loader2 className="w-6 h-6 animate-spin text-[#1a73e8]" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-full bg-[#f8f9fa] flex items-center justify-center px-4 py-20">
        <div className="w-full max-w-[380px] bg-white rounded-3xl border border-[#dadce0] shadow-sm p-6 sm:p-7 space-y-5">
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#e8f0fe] text-[#1a73e8] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-[#202124] tracking-tight">
              {t.adminTitle}
            </h1>
            <p className="text-xs text-[#5f6368] leading-relaxed">
              {t.adminGateDesc}
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="service-pin"
                className="block text-xs font-semibold text-[#3c4043]"
              >
                {t.pinLabel}
              </label>
              <input
                id="service-pin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (authError) setAuthError(null);
                }}
                placeholder="••••"
                className="w-full rounded-xl border border-[#dadce0] bg-[#f8f9fa] focus:bg-white px-4 py-3 text-center text-lg tracking-[0.4em] font-bold text-[#202124] focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/25 focus:border-[#1a73e8] transition"
              />
            </div>

            {authError && (
              <div
                role="alert"
                className="bg-[#fce8e6] border border-[#fad2cf] text-[#c5221f] text-xs rounded-xl px-3.5 py-2.5 text-center font-medium"
              >
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="btn-tactile w-full py-3 px-4 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
            >
              {loggingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span>{t.loginBtn}</span>
              )}
            </button>
          </form>

          <div className="pt-2 border-t border-[#e8eaed] text-center">
            <button
              type="button"
              onClick={onBackToMap}
              className="btn-tactile inline-flex items-center gap-1.5 text-xs font-semibold text-[#5f6368] hover:text-[#1a73e8]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {t.backToMap}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[#f8f9fa] px-4 sm:px-6 pt-24 pb-24">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={onBackToMap}
              className="btn-tactile inline-flex items-center gap-1.5 text-xs font-semibold text-[#5f6368] hover:text-[#1a73e8] mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {t.backToMap}
            </button>
            <h1 className="text-xl sm:text-2xl font-bold text-[#202124] tracking-tight">
              {t.adminTitle}
            </h1>
            <p className="text-xs sm:text-sm text-[#5f6368] mt-0.5">
              {t.adminSubtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="btn-tactile inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white hover:bg-[#f1f3f4] border border-[#dadce0] text-xs font-semibold text-[#3c4043]"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.logoutBtn}
          </button>
        </div>

        {/* Single-row KPI bar */}
        <div className="bg-white rounded-2xl border border-[#dadce0] grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#e8eaed] overflow-hidden">
          <div className="p-4">
            <p className="text-xs font-medium text-[#5f6368]">{t.kpiTotal}</p>
            <p className="text-2xl font-bold text-[#202124] tabular-nums mt-0.5">
              {stats.total}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-[#c5221f] flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#d93025]" />{" "}
              {t.statusNew}
            </p>
            <p className="text-2xl font-bold text-[#202124] tabular-nums mt-0.5">
              {stats.newCount}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-[#b06000] flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#f9ab00]" />{" "}
              {t.statusInProgress}
            </p>
            <p className="text-2xl font-bold text-[#202124] tabular-nums mt-0.5">
              {stats.inProgress}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-[#137333] flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1e8e3e]" />{" "}
              {t.statusResolved}
            </p>
            <p className="text-2xl font-bold text-[#202124] tabular-nums mt-0.5">
              {stats.resolved}
            </p>
          </div>
          <div className="p-4 col-span-2 sm:col-span-1">
            <p className="text-xs font-medium text-[#5f6368]">{t.kpiSupports}</p>
            <p className="text-2xl font-bold text-[#202124] tabular-nums mt-0.5">
              {stats.supports}
            </p>
          </div>
        </div>

        {/* Filter & Search bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "all", label: t.statusAll },
                { key: "new", label: t.statusNew },
                { key: "in_progress", label: t.statusInProgress },
                { key: "resolved", label: t.statusResolved },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setStatusFilter(item.key)}
                className={`btn-tactile px-3.5 py-1.5 rounded-full text-xs font-semibold border ${
                  statusFilter === item.key
                    ? "bg-[#e8f0fe] text-[#1967d2] border-[#d2e3fc]"
                    : "bg-white text-[#5f6368] border-[#dadce0] hover:bg-[#f1f3f4]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#5f6368] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.adminSearchPlaceholder}
              className="w-full bg-white border border-[#dadce0] rounded-full pl-8 pr-3.5 py-1.5 text-xs text-[#202124] placeholder:text-[#80868b] focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/25 focus:border-[#1a73e8]"
            />
          </div>
        </div>

        {/* Report rows */}
        <div className="bg-white rounded-2xl border border-[#dadce0] divide-y divide-[#e8eaed] overflow-hidden">
          {filtered.map((report) => {
            const draft = getDraft(report);
            const st = STATUS_META[report.status];
            const urg = URGENCY_META[report.urgency];

            return (
              <div key={report.id} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 ${st.badgeClass}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`}
                        />
                        {t.statusBadge[report.status]}
                      </span>
                      {report.status !== "resolved" && urg.bangs && (
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-full ${urg.badgeClass}`}
                        >
                          {urg.bangs} {t.urgencyLabel[report.urgency]}
                        </span>
                      )}
                      <span className="text-xs text-[#5f6368] inline-flex items-center gap-1 tabular-nums ml-1">
                        <ThumbsUp className="w-3 h-3 text-[#80868b]" />
                        {report.supports}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-[15px] font-bold text-[#202124]">
                      {report.title}
                    </h3>
                    <p className="text-xs text-[#5f6368]">
                      {report.address} ·{" "}
                      <span className="text-[#202124] font-medium">
                        {report.authority}
                      </span>
                    </p>
                  </div>
                  <span className="text-xs text-[#80868b] tabular-nums shrink-0">
                    {t.slaPrefix} {report.slaDays} {t.daysShort}
                  </span>
                </div>

                <p className="text-xs text-[#3c4043] leading-relaxed">
                  {report.description}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1 items-center">
                  <div className="sm:col-span-3">
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setDraft(report, {
                          status: e.target.value as ReportStatus,
                        })
                      }
                      className="w-full rounded-xl border border-[#dadce0] px-3 py-2 text-xs font-semibold text-[#202124] bg-[#f8f9fa] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/25 focus:border-[#1a73e8]"
                    >
                      <option value="new">{t.statusBadge.new}</option>
                      <option value="in_progress">
                        {t.statusBadge.in_progress}
                      </option>
                      <option value="resolved">{t.statusBadge.resolved}</option>
                    </select>
                  </div>
                  <div className="sm:col-span-5">
                    <input
                      type="text"
                      value={draft.comment}
                      onChange={(e) =>
                        setDraft(report, { comment: e.target.value })
                      }
                      placeholder={t.commentPlaceholder}
                      className="w-full rounded-xl border border-[#dadce0] px-3 py-2 text-xs bg-[#f8f9fa] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/25 focus:border-[#1a73e8]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="btn-tactile w-full py-2 px-2.5 rounded-xl bg-[#f1f3f4] hover:bg-[#e8f0fe] text-[#3c4043] hover:text-[#1967d2] text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer">
                      <Camera className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {draft.resolutionPhoto
                          ? t.replaceResultPhotoBtn
                          : t.resultPhotoBtn}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleResultPhoto(report, e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      disabled={savingId === report.id}
                      onClick={() => handleSave(report)}
                      className="btn-tactile w-full py-2 px-3 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      {savedId === report.id ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          {t.savedBtn}
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5" />
                          {t.updateBtn}
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {draft.resolutionPhoto && (
                  <div className="flex items-center gap-2.5 pt-1">
                    <div className="relative w-24 h-16 rounded-xl overflow-hidden border border-[#ceead6]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={draft.resolutionPhoto}
                        alt={t.photoAfter}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft(report, { resolutionPhoto: null })
                        }
                        className="absolute top-1 right-1 bg-[#202124]/80 text-white rounded-full p-0.5"
                        aria-label="Удалить фото"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="text-[11px] font-medium text-[#137333]">
                      {t.photoAfter}
                    </span>
                  </div>
                )}
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div className="p-10 text-center text-[#5f6368] text-sm">
              {t.emptyTitle}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
