import { NextRequest, NextResponse } from "next/server";
import { analyzeIssue } from "@/lib/ai";
import { signAnalysisResult } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { findNearbyDuplicates } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit("analyze", ip, 15, 5 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Слишком много проверок подряд. Подождите ${limit.retryAfterSec} сек.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { description, address, lat, lng, photoDataUrl, lang } = body;

    if (!description || typeof description !== "string" || description.trim().length < 5) {
      return NextResponse.json(
        { error: "Пожалуйста, опишите проблему подробнее (минимум 5 символов)." },
        { status: 400 }
      );
    }

    if (description.trim().length > 1500) {
      return NextResponse.json(
        { error: "Описание слишком длинное (максимум 1500 символов)." },
        { status: 400 }
      );
    }

    const numLat = Number(lat);
    const numLng = Number(lng);
    if (Number.isNaN(numLat) || Number.isNaN(numLng)) {
      return NextResponse.json(
        { error: "Некорректные координаты на карте." },
        { status: 400 }
      );
    }

    const cleanDesc = description.trim();
    const analysis = await analyzeIssue({
      description: cleanDesc,
      address: typeof address === "string" ? address : undefined,
      lat: numLat,
      lng: numLng,
      photoDataUrl: typeof photoDataUrl === "string" ? photoDataUrl : undefined,
      lang: lang === "kk" ? "kk" : "ru",
    });

    if (!analysis.isValidViolation) {
      return NextResponse.json({
        analysis,
        analysisToken: null,
        duplicates: [],
      });
    }

    const analysisToken = signAnalysisResult(analysis, cleanDesc, numLat, numLng);
    const duplicates = await findNearbyDuplicates(
      numLat,
      numLng,
      analysis.category
    );

    return NextResponse.json({ analysis, analysisToken, duplicates });
  } catch (err) {
    console.error("Analyze API error:", err);
    return NextResponse.json(
      { error: "Ошибка обработки обращения." },
      { status: 500 }
    );
  }
}
