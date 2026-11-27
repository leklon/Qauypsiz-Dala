"use client";

import { useEffect, useState } from "react";
import { AIAnalysisResult, DuplicateMatch, Report } from "@/types/report";
import { URGENCY_META } from "@/lib/categories";
import { Lang, UI_TEXT } from "@/lib/i18n";
import { compressImageFile } from "@/lib/imageCompress";
import { PickedLocation } from "@/components/AlmatyMap";
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  GitMerge,
  Loader2,
  MapPin,
  PhoneCall,
  ShieldAlert,
  X,
} from "lucide-react";

interface ReportModalProps {
  location: PickedLocation | null;
  lang: Lang;
  onClose: () => void;
  onCreated: (report: Report) => void;
  onMerged: (report: Report) => void;
}

export default function ReportModal({
  location,
  lang,
  onClose,
  onCreated,
  onMerged,
}: ReportModalProps) {
  const t = UI_TEXT[lang];

  const [address, setAddress] = useState("");
  const [description, setDescription] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(
    undefined
  );
  const [compressing, setCompressing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AIAnalysisResult | null>(null);
  const [analysisToken, setAnalysisToken] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);

  useEffect(() => {
    if (!location) return;
    setAddress(location.address);
    setDescription("");
    setPhotoDataUrl(undefined);
    setAnalysis(null);
    setAnalysisToken(null);
    setDuplicates([]);
    setError(null);
  }, [location]);

  if (!location) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    setError(null);
    try {
      const compressed = await compressImageFile(file, 1080, 0.78);
      setPhotoDataUrl(compressed);
      if (analysis) {
        setAnalysis(null);
        setAnalysisToken(null);
      }
    } catch {
      setError("Не удалось обработать фото. Попробуйте другой файл.");
    } finally {
      setCompressing(false);
      e.target.value = "";
    }
  };

  const handleAnalyze = async () => {
    if (description.trim().length < 5) {
      setError("Опишите проблему подробнее (минимум 5 символов).");
      return;
    }
    setError(null);
    setAnalyzing(true);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: description.trim(),
          address: address.trim(),
          lat: location.lat,
          lng: location.lng,
          photoDataUrl,
          lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не удалось обработать обращение.");
        return;
      }
      setAnalysis(data.analysis);
      setAnalysisToken(data.analysisToken || null);
      setDuplicates(data.duplicates || []);
    } catch {
      setError("Ошибка сети при обработке обращения.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmitNew = async () => {
    if (!analysis) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: description.trim(),
          address: address.trim(),
          lat: location.lat,
          lng: location.lng,
          photoDataUrl,
          analysisToken,
          lang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не удалось опубликовать обращение.");
        return;
      }
      onCreated(data.report);
    } catch {
      setError("Ошибка сети при сохранении.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleMerge = async (targetId: string) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/reports/${targetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "merge" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не удалось объединить обращение.");
        return;
      }
      onMerged(data.report);
    } catch {
      setError("Ошибка сети при объединении.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[600] flex items-end sm:items-center justify-center bg-[#202124]/35 backdrop-blur-[1.5px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:max-w-[496px] max-h-[92dvh] rounded-t-[24px] sm:rounded-[20px] shadow-2xl border border-[#dadce0] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-3.5 border-b border-[#e8eaed] flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#202124] tracking-tight">
              {t.newReportTitle}
            </h2>
            <p className="text-xs text-[#5f6368] flex items-center gap-1 mt-0.5 tabular-nums">
              <MapPin className="w-3.5 h-3.5 text-[#1a73e8]" />
              {location.district ? `${location.district} · ` : ""}
              {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-tactile p-2 rounded-full hover:bg-[#f1f3f4] text-[#5f6368] hover:text-[#202124]"
            aria-label="Закрыть окно"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="report-address"
              className="block text-xs font-semibold text-[#3c4043]"
            >
              {t.addressLabel}
            </label>
            <input
              id="report-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={t.addressPlaceholder}
              className="w-full rounded-xl border border-[#dadce0] bg-[#f8f9fa] focus:bg-white px-3.5 py-2.5 text-sm text-[#202124] placeholder:text-[#80868b] focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/25 focus:border-[#1a73e8] transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="report-description"
              className="block text-xs font-semibold text-[#3c4043]"
            >
              {t.descLabel}
            </label>
            <textarea
              id="report-description"
              rows={3}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (analysis) {
                  setAnalysis(null);
                  setAnalysisToken(null);
                }
              }}
              placeholder={t.descPlaceholder}
              className="w-full rounded-xl border border-[#dadce0] bg-[#f8f9fa] focus:bg-white px-3.5 py-2.5 text-sm text-[#202124] placeholder:text-[#80868b] focus:outline-none focus:ring-2 focus:ring-[#1a73e8]/25 focus:border-[#1a73e8] resize-none transition"
            />
          </div>

          <div>
            <label className="btn-tactile inline-flex items-center gap-2 text-xs font-semibold text-[#1967d2] bg-[#e8f0fe] hover:bg-[#d2e3fc] px-3.5 py-2 rounded-full cursor-pointer">
              {compressing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>
                {compressing
                  ? t.compressingPhoto
                  : photoDataUrl
                    ? t.replacePhoto
                    : t.addPhoto}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </label>
            {photoDataUrl && (
              <div className="mt-2.5 relative w-32 h-24 rounded-xl overflow-hidden border border-[#dadce0]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoDataUrl}
                  alt="Фото"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl(undefined)}
                  className="absolute top-1.5 right-1.5 bg-[#202124]/80 text-white rounded-full p-1"
                  aria-label="Удалить фото"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="bg-[#fce8e6] border border-[#fad2cf] text-[#c5221f] text-xs rounded-xl px-3.5 py-2.5 font-medium"
            >
              {error}
            </div>
          )}

          {/* Rejected: Not a violation / Spam */}
          {analysis && !analysis.isValidViolation && (
            <div className="bg-[#fce8e6] border border-[#fad2cf] rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[#c5221f]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  {analysis.rejectionCategory === "spam"
                    ? t.rejectedSpam
                    : analysis.rejectionCategory === "abusive"
                      ? t.rejectedAbusive
                      : analysis.rejectionCategory === "gibberish"
                        ? t.rejectedGibberish
                        : t.rejectedNotViolation}
                </span>
              </div>
              <p className="text-xs text-[#7f1d1d] leading-relaxed">
                {analysis.rejectionReason}
              </p>
              <p className="text-[11px] text-[#991b1b]/80 pt-1">
                {t.rejectedHint}
              </p>
            </div>
          )}

          {/* Accepted Routing Result */}
          {analysis && analysis.isValidViolation && (
            <div className="space-y-3 pt-1">
              {analysis.isEmergency && (
                <div className="bg-[#d93025] text-white rounded-2xl p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <p className="font-bold">{t.emergencyTitle}</p>
                      <p className="opacity-90 mt-0.5">{t.emergencyDesc}</p>
                    </div>
                  </div>
                  <a
                    href="tel:102"
                    className="btn-tactile bg-white text-[#c5221f] font-bold text-xs px-3 py-2 rounded-full inline-flex items-center gap-1 shrink-0"
                  >
                    <PhoneCall className="w-3.5 h-3.5" /> 102
                  </a>
                </div>
              )}

              {duplicates.length > 0 && (
                <div className="bg-[#fef7e0] border border-[#fde293] rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#b06000]">
                    <GitMerge className="w-4 h-4" />
                    <span>
                      {t.duplicateTitle} ({duplicates[0].distanceMeters}{" "}
                      {t.metersShort})
                    </span>
                  </div>
                  <p className="text-xs text-[#7a4b00] leading-relaxed">
                    {t.duplicateDesc}
                  </p>
                  {duplicates.map(({ report: dup, distanceMeters }) => (
                    <div
                      key={dup.id}
                      className="bg-white rounded-xl p-3 border border-[#fde293] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#202124] truncate">
                          {dup.title}
                        </p>
                        <p className="text-[11px] text-[#5f6368] tabular-nums mt-0.5">
                          {distanceMeters} {t.metersShort} · {t.supportsPrefix}{" "}
                          {dup.supports}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleMerge(dup.id)}
                        className="btn-tactile bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs font-semibold px-3.5 py-2 rounded-full shrink-0"
                      >
                        {t.mergeBtn}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-[#f8f9fa] border border-[#dadce0] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#137333]">
                    {t.authorityReady}
                  </span>
                  {URGENCY_META[analysis.urgency].bangs && (
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full ${URGENCY_META[analysis.urgency].badgeClass}`}
                    >
                      {URGENCY_META[analysis.urgency].bangs}{" "}
                      {t.urgencyLabel[analysis.urgency]}
                    </span>
                  )}
                </div>

                <p className="text-sm font-bold text-[#202124] leading-snug">
                  {analysis.title}
                </p>

                <div className="space-y-2.5 pt-2.5 border-t border-[#e8eaed] text-xs">
                  <div>
                    <span className="block text-[#5f6368] font-medium">
                      {t.authorityLabel}
                    </span>
                    <span className="block font-semibold text-[#202124] mt-0.5">
                      {analysis.authority}
                    </span>
                    <span className="block text-[#5f6368] mt-0.5">
                      {analysis.authorityContact} · {t.slaPrefix}{" "}
                      {analysis.slaDays} {t.daysShort}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[#5f6368] font-medium">
                      {t.legalTitle}
                    </span>
                    <span className="block text-[#3c4043] leading-relaxed mt-0.5">
                      {analysis.legalReference}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#e8eaed] bg-white flex items-center gap-2">
          {!analysis ? (
            <button
              type="button"
              disabled={analyzing || compressing}
              onClick={handleAnalyze}
              className="btn-tactile w-full py-3 px-4 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/40"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t.checkingBtn}</span>
                </>
              ) : (
                <>
                  <span>{t.continueBtn}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          ) : !analysis.isValidViolation ? (
            <button
              type="button"
              onClick={() => {
                setAnalysis(null);
                setAnalysisToken(null);
              }}
              className="btn-tactile w-full py-3 px-4 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#202124] font-semibold text-sm"
            >
              {t.fixDescBtn}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setAnalysis(null)}
                className="btn-tactile py-3 px-4 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#3c4043] font-semibold text-sm"
              >
                {t.backBtn}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitNew}
                className="btn-tactile flex-1 py-3 px-4 rounded-full bg-[#1a73e8] hover:bg-[#1557b0] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4" />
                )}
                <span>{t.submitBtn}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
