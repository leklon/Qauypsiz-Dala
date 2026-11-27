import { ReportCategory, ReportStatus, UrgencyLevel } from "@/types/report";

export const CATEGORY_META: Record<ReportCategory, { label: string }> = {
  safety: { label: "Общественная безопасность" },
  narcograffiti: { label: "Наркограффити / незаконная реклама" },
  lighting: { label: "Уличное освещение" },
  roads: { label: "Дороги, люки и светофоры" },
  ecology: { label: "Экология и благоустройство" },
  campus: { label: "Безопасный кампус" },
  other: { label: "Городская инфраструктура" },
};

export const STATUS_META: Record<
  ReportStatus,
  {
    label: string;
    color: string;
    pinTextColor: string;
    badgeClass: string;
    dotClass: string;
  }
> = {
  new: {
    label: "Новая",
    color: "#d93025",
    pinTextColor: "#ffffff",
    badgeClass: "bg-[#fce8e6] text-[#c5221f] border-[#fad2cf]",
    dotClass: "bg-[#d93025]",
  },
  in_progress: {
    label: "В работе",
    color: "#fbbc04",
    pinTextColor: "#3c2a00",
    badgeClass: "bg-[#fef7e0] text-[#b06000] border-[#fde293]",
    dotClass: "bg-[#f9ab00]",
  },
  resolved: {
    label: "Решена",
    color: "#1e8e3e",
    pinTextColor: "#ffffff",
    badgeClass: "bg-[#e6f4ea] text-[#137333] border-[#ceead6]",
    dotClass: "bg-[#1e8e3e]",
  },
};

export const URGENCY_META: Record<
  UrgencyLevel,
  {
    label: string;
    rank: number;
    bangs: string;
    pinBg: string;
    pinText: string;
    badgeClass: string;
  }
> = {
  low: {
    label: "Низкая",
    rank: 1,
    bangs: "",
    pinBg: "#5f6368",
    pinText: "#ffffff",
    badgeClass: "bg-[#f1f3f4] text-[#5f6368]",
  },
  medium: {
    label: "Средняя",
    rank: 2,
    bangs: "!",
    pinBg: "#e37400",
    pinText: "#ffffff",
    badgeClass: "bg-[#fef7e0] text-[#b06000] border border-[#fde293]",
  },
  high: {
    label: "Высокая",
    rank: 3,
    bangs: "!!",
    pinBg: "#e8710a",
    pinText: "#ffffff",
    badgeClass: "bg-[#feefe3] text-[#c55100] border border-[#fdc69c]",
  },
  critical: {
    label: "Критическая",
    rank: 4,
    bangs: "!!!",
    pinBg: "#a50e0e",
    pinText: "#ffffff",
    badgeClass: "bg-[#fce8e6] text-[#a50e0e] border border-[#f6aea9]",
  },
};
