import { NextRequest } from "next/server";
import { RejectionCategory } from "@/types/report";

interface RateBucket {
  timestamps: number[];
}

// In-memory rate limiters (per server instance)
const buckets = new Map<string, RateBucket>();
const recentSubmissions = new Map<string, number>(); // key: ip:normalizedText -> timestamp
const activeVotes = new Set<string>(); // key: ip:reportId

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local-client";
}

export function checkRateLimit(
  namespace: string,
  ip: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const key = `${namespace}:${ip}`;
  const now = Date.now();
  const cutoff = now - windowMs;

  const bucket = buckets.get(key) || { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSec };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return { allowed: true, retryAfterSec: 0 };
}

export function checkDuplicateTextSubmission(
  ip: string,
  description: string,
  windowMs = 10 * 60 * 1000
): boolean {
  const now = Date.now();
  const normalized = description.trim().toLowerCase().replace(/\s+/g, " ");
  const key = `${ip}:${normalized}`;

  // Clean stale entries opportunistically
  for (const [k, ts] of recentSubmissions.entries()) {
    if (now - ts > windowMs) recentSubmissions.delete(k);
  }

  const prev = recentSubmissions.get(key);
  if (prev && now - prev < windowMs) {
    return true; // duplicate spam
  }
  return false;
}

export function recordTextSubmission(ip: string, description: string) {
  const normalized = description.trim().toLowerCase().replace(/\s+/g, " ");
  recentSubmissions.set(`${ip}:${normalized}`, Date.now());
}

export function tryRegisterVote(ip: string, reportId: string): boolean {
  const key = `${ip}:${reportId}`;
  if (activeVotes.has(key)) return false;
  activeVotes.add(key);
  return true;
}

export function tryRemoveVote(ip: string, reportId: string): boolean {
  const key = `${ip}:${reportId}`;
  if (!activeVotes.has(key)) return false;
  activeVotes.delete(key);
  return true;
}

export interface PreModerationResult {
  passed: boolean;
  reason?: string;
  category?: RejectionCategory;
}

// Fast local anti-spam & nonsense filter executed BEFORE calling external APIs
export function preCheckSpamOrAbuse(description: string): PreModerationResult {
  const raw = description.trim();
  const lower = raw.toLowerCase();

  if (raw.length < 8) {
    return {
      passed: false,
      category: "gibberish",
      reason:
        "Описание слишком короткое. Укажите конкретно, в чём заключается проблема или нарушение.",
    };
  }

  // Repeated character spam: "аааааа", "!!!!!!", "111111"
  if (/(.)\1{5,}/u.test(lower)) {
    return {
      passed: false,
      category: "gibberish",
      reason:
        "Сообщение похоже на случайный набор символов. Опишите реальную проблему понятным текстом.",
    };
  }

  // Must contain actual letters (not just numbers or punctuation)
  const letters = raw.match(/[а-яёәіңғүұқөһa-z]/gi) || [];
  if (letters.length < 5 || letters.length / raw.length < 0.45) {
    return {
      passed: false,
      category: "gibberish",
      reason:
        "Текст содержит слишком мало осмысленных слов. Пожалуйста, опишите проблему словами.",
    };
  }

  // Keyboard smash / gibberish patterns
  if (
    /^(asdf|qwer|zxcv|йцук|фыва|ячсм|ghbdtn|test|тест|проверка|привет|салем|хай|hello|hi|ок|лол|кек|12345)/i.test(
      lower
    ) &&
    raw.split(/\s+/).length <= 4
  ) {
    return {
      passed: false,
      category: "not_a_violation",
      reason:
        "Это похоже на тестовое сообщение или приветствие, а не на городскую проблему или правонарушение.",
    };
  }

  // Commercial spam, links, betting/crypto/ads
  if (
    /(https?:\/\/|www\.|t\.me\/|wa\.me\/|@[a-z0-9_]{4,}|продам|куплю|сдам квартиру|заработок|казино|ставк|крипт|подписывай|скидк.*%)/i.test(
      lower
    ) &&
    !/нарко|граффити|закладк|трафарет|реклам.*нарк|стен/i.test(lower)
  ) {
    return {
      passed: false,
      category: "spam",
      reason:
        "Обнаружены признаки рекламы или сторонних ссылок. Платформа принимает только сообщения о городских проблемах и нарушениях.",
    };
  }

  // Profanity / abusive spam
  if (
    /\b(бляд|блят|сука|хуй|хуе|пизд|ебан|ёбан|ебат|нахуй|пидор|гандон|долбоеб|долбоёб|мразь)\w*/i.test(
      lower
    )
  ) {
    return {
      passed: false,
      category: "abusive",
      reason:
        "Обращение содержит нецензурную лексику или оскорбления. Пожалуйста, опишите проблему в корректной форме.",
    };
  }

  // Excessive ALL CAPS shouting (for longer strings)
  const upperLetters = raw.match(/[А-ЯЁA-Z]/g) || [];
  if (letters.length >= 16 && upperLetters.length / letters.length > 0.85) {
    return {
      passed: false,
      category: "spam",
      reason:
        "Пожалуйста, не используйте сплошной заглавный текст (CAPS LOCK) — опишите ситуацию спокойно и по делу.",
    };
  }

  return { passed: true };
}
