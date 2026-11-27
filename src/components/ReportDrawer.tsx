"use client";

import { useState } from "react";
import { Report } from "@/types/report";
import { STATUS_META, URGENCY_META } from "@/lib/categories";
import { Lang, UI_TEXT } from "@/lib/i18n";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Share2,
  ThumbsUp,
  X,
} from "lucide-react";

interface ReportDrawerProps {
  report: Report | null;
  supported: boolean;
  lang: Lang;
  onClose: () => void;
  onToggleSupport: (id: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export default function ReportDrawer({
  report,
  supported,
  lang,
  onClose,
  onToggleSupport,
  onNotify,
}: ReportDrawerProps) {
  const [copied, setCopied] = useState(false);
  const [showAppeal, setShowAppeal] = useState(false);
  const [loadingSupport, setLoadingSupport] = useState(false);

  if (!report) return null;

  const t = UI_TEXT[lang];
  const st = STATUS_META[report.status];
  const urg = URGENCY_META[report.urgency];

  const isInProgressOrDone =
    report.status === "in_progress" || report.status === "resolved";
  const isResolved = report.status === "resolved";

  const locale = lang === "kk" ? "kk-KZ" : "ru-RU";
  const createdFormatted = new Date(report.createdAt).toLocaleString(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  const updatedFormatted = new Date(report.updatedAt).toLocaleString(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

  const handleCopyAppeal = async () => {
    try {
      await navigator.clipboard.writeText(report.formalAppeal);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/?report=${encodeURIComponent(report.id)}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Qauypsiz Dala — ${report.title}`,
          text: `${report.title} (${report.address})`,
          url: shareUrl,
        });
        return;
      } catch {
        // user cancelled or unsupported — fall through to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      onNotify(t.linkCopied);
    } catch {
      // ignore
    }
  };

  const handleSupport = async () => {
    setLoadingSupport(true);
    try {
      await onToggleSupport(report.id);
    } finally {
      setLoadingSupport(false);
    }
  };

  const hasBefore = Boolean(report.photoDataUrl);
  const hasAfter = Boolean(report.resolutionPhotoDataUrl);

  return (
    <div
      className="fixed inset-0 z-[550] flex items-end sm:items-stretch sm:justify-end bg-[#202124]/25 backdrop-blur-[1.5px] sm:p-3"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full sm:w-[428px] max-h-[88dvh] sm:max-h-full rounded-t-[24px] sm:rounded-[20px] shadow-2xl border border-[#dadce0] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-4 border-b border-[#e8eaed] flex items-start justify-between gap-2">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1.5 ${st.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                {t.statusBadge[report.status]}
              </span>
              {!isResolved && urg.bangs && (
                <span
                  className={`text-xs font-bold px-2 py-0.5 rounded-full ${urg.badgeClass}`}
                >
                  {urg.bangs} {t.urgencyLabel[report.urgency]}
                </span>
              )}
              {report.mergedCount > 1 && (
                <span className="text-xs font-medium text-[#5f6368] tabular-nums px-1">
                  {t.mergedPrefix} {report.mergedCount}
                </span>
              )}
            </div>
            <h2 className="text-[18px] font-bold text-[#202124] leading-snug tracking-tight">
              {report.title}
            </h2>
            <p className="text-xs text-[#5f6368] leading-relaxed">
              {report.address}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleShare}
              className="btn-tactile p-2 rounded-full hover:bg-[#e8f0fe] text-[#5f6368] hover:text-[#1a73e8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/30"
              aria-label={t.shareLink}
              title={t.shareLink}
            >
              <Share2 className="w-[18px] h-[18px]" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-tactile p-2 rounded-full hover:bg-[#f1f3f4] text-[#5f6368] hover:text-[#202124] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/30"
              aria-label="Закрыть"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Before / After Photos */}
          {(hasBefore || hasAfter) && (
            <div
              className={`grid gap-2.5 ${
                hasBefore && hasAfter ? "grid-cols-2" : "grid-cols-1"
              }`}
            >
              {hasBefore && (
                <div className="relative rounded-2xl overflow-hidden border border-[#dadce0]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={report.photoDataUrl}
                    alt={t.photoBefore}
                    className={`w-full object-cover ${
                      hasAfter ? "h-36" : "max-h-56"
                    }`}
                  />
                  {hasAfter && (
                    <span className="absolute top-2 left-2 bg-[#202124]/80 text-white text-[10.5px] font-semibold px-2 py-0.5 rounded-full">
                      {t.photoBefore}
                    </span>
                  )}
                </div>
              )}
              {hasAfter && (
                <div className="relative rounded-2xl overflow-hidden border border-[#ceead6]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={report.resolutionPhotoDataUrl}
                    alt={t.photoAfter}
                    className={`w-full object-cover ${
                      hasBefore ? "h-36" : "max-h-56"
                    }`}
                  />
                  <span className="absolute top-2 left-2 bg-[#1e8e3e] text-white text-[10.5px] font-semibold px-2 py-0.5 rounded-full">
                    {t.photoAfter}
                  </span>
                </div>
              )}
            </div>
          )}

          <div>
            <p className="text-sm text-[#3c4043] leading-relaxed">
              {report.description}
            </p>
          </div>

          {/* Resolution Timeline */}
          <div className="pt-4 border-t border-[#e8eaed]">
            <h3 className="text-xs font-semibold text-[#5f6368] mb-3.5">
              {t.timelineTitle}
            </h3>
            <ol className="relative space-y-4 pl-6 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-[1.5px] before:bg-[#dadce0]">
              <li className="relative">
                <span className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full bg-[#1a73e8] ring-4 ring-white" />
                <p className="text-xs font-semibold text-[#202124]">
                  {t.stepRegistered}
                </p>
                <p className="text-xs text-[#5f6368] tabular-nums mt-0.5">
                  {createdFormatted}
                </p>
              </li>

              <li className="relative">
                <span className="absolute -left-6 top-1 w-3.5 h-3.5 rounded-full bg-[#1a73e8] ring-4 ring-white" />
                <p className="text-xs font-semibold text-[#202124]">
                  {t.stepRouted}
                </p>
                <p className="text-xs font-medium text-[#3c4043] mt-0.5">
                  {report.authority}
                </p>
                <p className="text-[11px] text-[#5f6368] mt-0.5">
                  {report.authorityContact} · {t.slaPrefix} {report.slaDays}{" "}
                  {t.daysShort}
                </p>
              </li>

              <li className="relative">
                <span
                  className={`absolute -left-6 top-1 w-3.5 h-3.5 rounded-full ring-4 ring-white ${
                    isInProgressOrDone
                      ? isResolved
                        ? "bg-[#1e8e3e]"
                        : "bg-[#f9ab00]"
                      : "bg-[#dadce0]"
                  }`}
                />
                <p
                  className={`text-xs font-semibold ${
                    isInProgressOrDone ? "text-[#202124]" : "text-[#80868b]"
                  }`}
                >
                  {t.stepInProgress}
                </p>
                {report.officialComment ? (
                  <div className="mt-1.5 bg-[#e8f0fe]/70 border border-[#d2e3fc] rounded-xl px-3 py-2 text-xs text-[#202124] leading-relaxed">
                    {report.officialComment}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#80868b] mt-0.5">
                    {isInProgressOrDone
                      ? `${t.updatedPrefix} ${updatedFormatted}`
                      : t.waitingService}
                  </p>
                )}
              </li>

              <li className="relative">
                <span
                  className={`absolute -left-6 top-1 w-3.5 h-3.5 rounded-full ring-4 ring-white ${
                    isResolved ? "bg-[#1e8e3e]" : "bg-[#dadce0]"
                  }`}
                />
                <p
                  className={`text-xs font-semibold ${
                    isResolved ? "text-[#137333]" : "text-[#80868b]"
                  }`}
                >
                  {t.stepResolved}
                </p>
                {isResolved && (
                  <p className="text-[11px] text-[#5f6368] tabular-nums mt-0.5">
                    {t.closedPrefix} {updatedFormatted}
                  </p>
                )}
              </li>
            </ol>
          </div>

          {/* Legal reference */}
          <div className="pt-4 border-t border-[#e8eaed] space-y-1">
            <h3 className="text-xs font-semibold text-[#5f6368]">
              {t.legalTitle}
            </h3>
            <p className="text-xs text-[#3c4043] leading-relaxed">
              {report.legalReference}
            </p>
          </div>

          {/* Collapsible official eOtinish document */}
          <div className="border border-[#dadce0] rounded-2xl overflow-hidden bg-[#f8f9fa]">
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowAppeal((v) => !v)}
                className="flex items-center gap-1.5 text-xs font-semibold text-[#202124] hover:text-[#1a73e8] text-left"
              >
                {showAppeal ? (
                  <ChevronUp className="w-4 h-4 text-[#5f6368]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#5f6368]" />
                )}
                <span>{t.officialAppeal}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyAppeal}
                className="btn-tactile text-xs font-semibold text-[#1a73e8] hover:bg-[#e8f0fe] px-2.5 py-1 rounded-full inline-flex items-center gap-1 shrink-0"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#1e8e3e]" />
                    <span>{t.copied}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t.copy}</span>
                  </>
                )}
              </button>
            </div>
            {showAppeal && (
              <div className="px-3.5 pb-3 pt-1.5 border-t border-[#e8eaed]">
                <pre className="text-xs text-[#5f6368] whitespace-pre-wrap font-sans leading-relaxed max-h-44 overflow-y-auto">
                  {report.formalAppeal}
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="px-5 py-3.5 border-t border-[#e8eaed] bg-white">
          <button
            type="button"
            disabled={loadingSupport}
            onClick={handleSupport}
            className={`btn-tactile w-full py-3 px-4 rounded-full font-semibold text-sm flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1a73e8]/40 ${
              supported
                ? "bg-[#e8f0fe] text-[#1967d2] border border-[#d2e3fc]"
                : "bg-[#1a73e8] hover:bg-[#1557b0] text-white"
            }`}
          >
            <ThumbsUp className="w-4 h-4" />
            <span>{supported ? t.supportedAction : t.supportAction}</span>
            <span
              className={`tabular-nums px-2 py-0.5 rounded-full text-xs font-bold ${
                supported
                  ? "bg-white text-[#1967d2]"
                  : "bg-white/20 text-white"
              }`}
            >
              {report.supports}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
