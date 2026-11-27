import fs from "fs";
import path from "path";
import {
  DuplicateMatch,
  Report,
  ReportCategory,
  ReportStatus,
  UrgencyLevel,
} from "@/types/report";
import { getDistanceMeters } from "./geo";
import { buildSeedReports } from "./seedData";

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "reports.json");

let memoryReports: Report[] | null = null;
let supabaseSeeded = false;

function getSupabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim()
    .replace(/\/rest\/v1\/?$/i, "")
    .replace(/\/+$/, "");
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  ).trim();
  if (!url || !key) return null;
  return { url, key };
}

interface DbReportRow {
  id: string;
  title: string;
  description: string;
  lat: number;
  lng: number;
  address: string;
  category: string;
  category_label: string;
  urgency: string;
  urgency_label: string;
  authority: string;
  authority_contact: string;
  legal_reference: string;
  sla_days: number;
  formal_appeal: string;
  status: string;
  supports: number;
  merged_count: number;
  photo_data_url?: string | null;
  resolution_photo_data_url?: string | null;
  official_comment?: string | null;
  ai_source?: string | null;
  created_at: string;
  updated_at: string;
}

function toDbRow(r: Report): DbReportRow {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    lat: r.lat,
    lng: r.lng,
    address: r.address,
    category: r.category,
    category_label: r.categoryLabel,
    urgency: r.urgency,
    urgency_label: r.urgencyLabel,
    authority: r.authority,
    authority_contact: r.authorityContact,
    legal_reference: r.legalReference,
    sla_days: r.slaDays,
    formal_appeal: r.formalAppeal,
    status: r.status,
    supports: r.supports,
    merged_count: r.mergedCount,
    photo_data_url: r.photoDataUrl ?? null,
    resolution_photo_data_url: r.resolutionPhotoDataUrl ?? null,
    official_comment: r.officialComment ?? null,
    ai_source: r.aiSource ?? null,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
  };
}

function fromDbRow(row: DbReportRow): Report {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    lat: Number(row.lat),
    lng: Number(row.lng),
    address: row.address,
    category: row.category as ReportCategory,
    categoryLabel: row.category_label,
    urgency: row.urgency as UrgencyLevel,
    urgencyLabel: row.urgency_label,
    authority: row.authority,
    authorityContact: row.authority_contact,
    legalReference: row.legal_reference,
    slaDays: Number(row.sla_days) || 3,
    formalAppeal: row.formal_appeal,
    status: row.status as ReportStatus,
    supports: Number(row.supports) || 1,
    mergedCount: Number(row.merged_count) || 1,
    photoDataUrl: row.photo_data_url || undefined,
    resolutionPhotoDataUrl: row.resolution_photo_data_url || undefined,
    officialComment: row.official_comment || undefined,
    aiSource:
      row.ai_source === "gemini" || row.ai_source === "smart-engine"
        ? row.ai_source
        : undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function sbFetch(
  cfg: { url: string; key: string },
  endpoint: string,
  init?: RequestInit
) {
  return fetch(`${cfg.url}/rest/v1/${endpoint}`, {
    ...init,
    cache: "no-store",
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
}

// === Local JSON fallback ===
function ensureLocalLoaded(): Report[] {
  if (memoryReports) return memoryReports;
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length >= 20) {
        memoryReports = parsed;
        return memoryReports;
      }
    }
  } catch {
    // Fallback to seed data in memory
  }
  memoryReports = buildSeedReports();
  persistLocal(memoryReports);
  return memoryReports;
}

function persistLocal(reports: Report[]) {
  memoryReports = reports;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(reports, null, 2), "utf-8");
  } catch {
    // Read-only filesystem — keep in memory
  }
}

// === Public async store API ===
export async function getReports(): Promise<Report[]> {
  const cfg = getSupabaseConfig();
  if (cfg) {
    try {
      const res = await sbFetch(
        cfg,
        "reports?select=*&order=created_at.desc&limit=500"
      );
      if (res.ok) {
        const rows = (await res.json()) as DbReportRow[];
        if (rows.length === 0 && !supabaseSeeded) {
          supabaseSeeded = true;
          const seeds = buildSeedReports();
          await sbFetch(cfg, "reports", {
            method: "POST",
            headers: { Prefer: "resolution=ignore-duplicates" },
            body: JSON.stringify(seeds.map(toDbRow)),
          });
          return seeds;
        }
        return rows.map(fromDbRow);
      }
    } catch (err) {
      console.error("Supabase getReports error, falling back to local:", err);
    }
  }
  return ensureLocalLoaded();
}

export async function addReport(report: Report): Promise<Report> {
  const cfg = getSupabaseConfig();
  if (cfg) {
    try {
      const res = await sbFetch(cfg, "reports", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(toDbRow(report)),
      });
      if (res.ok) {
        const rows = (await res.json()) as DbReportRow[];
        if (rows[0]) return fromDbRow(rows[0]);
      }
    } catch (err) {
      console.error("Supabase addReport error:", err);
    }
  }

  const reports = ensureLocalLoaded();
  const updated = [report, ...reports];
  persistLocal(updated);
  return report;
}

async function getSingleSupabaseReport(
  cfg: { url: string; key: string },
  id: string
): Promise<Report | null> {
  const res = await sbFetch(
    cfg,
    `reports?id=eq.${encodeURIComponent(id)}&select=*&limit=1`
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as DbReportRow[];
  return rows[0] ? fromDbRow(rows[0]) : null;
}

export async function supportReport(
  id: string,
  delta: 1 | -1 = 1
): Promise<Report | null> {
  const cfg = getSupabaseConfig();
  if (cfg) {
    try {
      const current = await getSingleSupabaseReport(cfg, id);
      if (!current) return null;
      const nextSupports = Math.max(1, current.supports + delta);
      const updatedAt = new Date().toISOString();
      const res = await sbFetch(cfg, `reports?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ supports: nextSupports, updated_at: updatedAt }),
      });
      if (res.ok) {
        const rows = (await res.json()) as DbReportRow[];
        if (rows[0]) return fromDbRow(rows[0]);
      }
    } catch (err) {
      console.error("Supabase supportReport error:", err);
    }
  }

  const reports = ensureLocalLoaded();
  const idx = reports.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  const current = reports[idx];
  const next: Report = {
    ...current,
    supports: Math.max(1, current.supports + delta),
    updatedAt: new Date().toISOString(),
  };
  const copy = [...reports];
  copy[idx] = next;
  persistLocal(copy);
  return next;
}

export async function mergeIntoReport(id: string): Promise<Report | null> {
  const cfg = getSupabaseConfig();
  if (cfg) {
    try {
      const current = await getSingleSupabaseReport(cfg, id);
      if (!current) return null;
      const updatedAt = new Date().toISOString();
      const res = await sbFetch(cfg, `reports?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          supports: current.supports + 1,
          merged_count: current.mergedCount + 1,
          updated_at: updatedAt,
        }),
      });
      if (res.ok) {
        const rows = (await res.json()) as DbReportRow[];
        if (rows[0]) return fromDbRow(rows[0]);
      }
    } catch (err) {
      console.error("Supabase mergeIntoReport error:", err);
    }
  }

  const reports = ensureLocalLoaded();
  const idx = reports.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  const current = reports[idx];
  const next: Report = {
    ...current,
    supports: current.supports + 1,
    mergedCount: current.mergedCount + 1,
    updatedAt: new Date().toISOString(),
  };
  const copy = [...reports];
  copy[idx] = next;
  persistLocal(copy);
  return next;
}

export async function updateReportStatus(
  id: string,
  status: ReportStatus,
  officialComment?: string,
  resolutionPhotoDataUrl?: string | null
): Promise<Report | null> {
  const cfg = getSupabaseConfig();
  if (cfg) {
    try {
      const patch: Record<string, unknown> = {
        status,
        updated_at: new Date().toISOString(),
      };
      if (officialComment !== undefined) {
        patch.official_comment = officialComment || null;
      }
      if (resolutionPhotoDataUrl === null) {
        patch.resolution_photo_data_url = null;
      } else if (resolutionPhotoDataUrl !== undefined) {
        patch.resolution_photo_data_url = resolutionPhotoDataUrl;
      }
      const res = await sbFetch(cfg, `reports?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const rows = (await res.json()) as DbReportRow[];
        if (rows[0]) return fromDbRow(rows[0]);
      }
    } catch (err) {
      console.error("Supabase updateReportStatus error:", err);
    }
  }

  const reports = ensureLocalLoaded();
  const idx = reports.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  const current = reports[idx];
  const next: Report = {
    ...current,
    status,
    officialComment:
      officialComment !== undefined ? officialComment : current.officialComment,
    resolutionPhotoDataUrl:
      resolutionPhotoDataUrl === null
        ? undefined
        : resolutionPhotoDataUrl !== undefined
          ? resolutionPhotoDataUrl
          : current.resolutionPhotoDataUrl,
    updatedAt: new Date().toISOString(),
  };
  const copy = [...reports];
  copy[idx] = next;
  persistLocal(copy);
  return next;
}

export async function findNearbyDuplicates(
  lat: number,
  lng: number,
  category?: ReportCategory
): Promise<DuplicateMatch[]> {
  const reports = await getReports();
  const matches: DuplicateMatch[] = [];

  for (const report of reports) {
    if (report.status === "resolved") continue;
    const distanceMeters = getDistanceMeters(lat, lng, report.lat, report.lng);
    if (distanceMeters <= 180) {
      if (!category || report.category === category || distanceMeters <= 70) {
        matches.push({ report, distanceMeters });
      }
    }
  }

  return matches.sort((a, b) => a.distanceMeters - b.distanceMeters).slice(0, 3);
}
