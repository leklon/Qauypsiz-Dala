import { NextRequest, NextResponse } from "next/server";
import { analyzeIssue } from "@/lib/ai";
import { verifyAnalysisToken } from "@/lib/auth";
import { guessAlmatyArea } from "@/lib/geo";
import {
  checkDuplicateTextSubmission,
  checkRateLimit,
  getClientIp,
  recordTextSubmission,
} from "@/lib/rateLimit";
import { addReport, getReports } from "@/lib/store";
import { Report } from "@/types/report";

export async function GET() {
  const reports = await getReports();
  return NextResponse.json({ reports });
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit("create_report", ip, 5, 10 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Превышен лимит отправки обращений (защита от спама). Попробуйте через ${limit.retryAfterSec} сек.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { description, address, lat, lng, photoDataUrl, analysisToken, lang } = body;

    if (!description || typeof description !== "string" || description.trim().length < 5) {
      return NextResponse.json(
        { error: "Описание проблемы слишком короткое (минимум 5 символов)." },
        { status: 400 }
      );
    }

    if (description.trim().length > 1500) {
      return NextResponse.json(
        { error: "Описание слишком длинное (максимум 1500 символов)." },
        { status: 400 }
      );
    }

    const cleanDesc = description.trim();
    if (checkDuplicateTextSubmission(ip, cleanDesc)) {
      return NextResponse.json(
        { error: "Вы уже отправляли точно такое же обращение недавно." },
        { status: 429 }
      );
    }

    const numLat = Number(lat);
    const numLng = Number(lng);
    if (
      Number.isNaN(numLat) ||
      Number.isNaN(numLng) ||
      numLat < 42.9 ||
      numLat > 43.6 ||
      numLng < 76.5 ||
      numLng > 77.3
    ) {
      return NextResponse.json(
        { error: "Укажите точку в пределах города Алматы." },
        { status: 400 }
      );
    }

    const resolvedAddress =
      typeof address === "string" && address.trim().length > 0
        ? address.trim().slice(0, 180)
        : guessAlmatyArea(numLat, numLng);

    const safePhoto =
      typeof photoDataUrl === "string" &&
      photoDataUrl.startsWith("data:image/") &&
      photoDataUrl.length < 5_500_000
        ? photoDataUrl
        : undefined;

    const verified = verifyAnalysisToken(analysisToken, cleanDesc, numLat, numLng);
    const analysis =
      verified ||
      (await analyzeIssue({
        description: cleanDesc,
        address: resolvedAddress,
        lat: numLat,
        lng: numLng,
        photoDataUrl: safePhoto,
        lang: lang === "kk" ? "kk" : "ru",
      }));

    // Hard server-side enforcement: reject non-violations / spam
    if (!analysis.isValidViolation) {
      return NextResponse.json(
        {
          error:
            analysis.rejectionReason ||
            "Обращение не прошло проверку как нарушение или городская проблема.",
        },
        { status: 422 }
      );
    }

    const now = new Date().toISOString();
    const newReport: Report = {
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: analysis.title,
      description: cleanDesc,
      lat: numLat,
      lng: numLng,
      address: resolvedAddress,
      category: analysis.category,
      categoryLabel: analysis.categoryLabel,
      urgency: analysis.urgency,
      urgencyLabel: analysis.urgencyLabel,
      authority: analysis.authority,
      authorityContact: analysis.authorityContact,
      legalReference: analysis.legalReference,
      slaDays: analysis.slaDays,
      formalAppeal: analysis.formalAppeal,
      status: "new",
      supports: 1,
      mergedCount: 1,
      photoDataUrl: safePhoto,
      aiSource: analysis.aiSource,
      createdAt: now,
      updatedAt: now,
    };

    const saved = await addReport(newReport);
    recordTextSubmission(ip, cleanDesc);
    return NextResponse.json({ report: saved }, { status: 201 });
  } catch (err) {
    console.error("Create report error:", err);
    return NextResponse.json(
      { error: "Не удалось сохранить заявку." },
      { status: 500 }
    );
  }
}
