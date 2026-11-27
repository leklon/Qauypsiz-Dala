import crypto from "crypto";
import { NextRequest } from "next/server";
import { AIAnalysisResult } from "@/types/report";

export const SERVICE_COOKIE_NAME = "qd_service_session";

function getServicePin(): string {
  return (process.env.SERVICE_PIN || "2026").trim();
}

function getSecret(): string {
  return (
    process.env.SERVICE_AUTH_SECRET ||
    `qauypsiz-dala-secret-${getServicePin()}`
  );
}

export function verifyPin(inputPin: string): boolean {
  const expected = Buffer.from(getServicePin(), "utf8");
  const actual = Buffer.from(inputPin.trim(), "utf8");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function createSessionToken(): string {
  const payload = `service:${Date.now()}`;
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token?: string | null): boolean {
  if (!token) return false;
  const lastDot = token.lastIndexOf(".");
  if (lastDot === -1) return false;

  const payload = token.slice(0, lastDot);
  const sig = token.slice(lastDot + 1);
  if (!payload.startsWith("service:")) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedSig, "utf8");
  const actualBuf = Buffer.from(sig, "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function isServiceAuthenticated(req: NextRequest): boolean {
  const token = req.cookies.get(SERVICE_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

// HMAC-signed preview token so /api/reports reuses verified /api/analyze result (1 API call, zero spoofing)
interface SignedAnalysisEnvelope {
  analysis: AIAnalysisResult;
  descHash: string;
  lat: number;
  lng: number;
  exp: number;
}

function hashText(text: string): string {
  return crypto.createHash("sha256").update(text.trim()).digest("hex");
}

export function signAnalysisResult(
  analysis: AIAnalysisResult,
  description: string,
  lat: number,
  lng: number
): string {
  const envelope: SignedAnalysisEnvelope = {
    analysis,
    descHash: hashText(description),
    lat: Number(lat.toFixed(5)),
    lng: Number(lng.toFixed(5)),
    exp: Date.now() + 10 * 60 * 1000, // valid 10 minutes
  };
  const encoded = Buffer.from(JSON.stringify(envelope), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyAnalysisToken(
  token: unknown,
  description: string,
  lat: number,
  lng: number
): AIAnalysisResult | null {
  if (typeof token !== "string") return null;
  const dot = token.lastIndexOf(".");
  if (dot === -1) return null;

  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");

  const a = Buffer.from(expectedSig, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SignedAnalysisEnvelope;

    if (Date.now() > parsed.exp) return null;
    if (parsed.descHash !== hashText(description)) return null;
    if (
      parsed.lat !== Number(lat.toFixed(5)) ||
      parsed.lng !== Number(lng.toFixed(5))
    ) {
      return null;
    }
    return parsed.analysis;
  } catch {
    return null;
  }
}
