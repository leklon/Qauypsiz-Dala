import { NextRequest, NextResponse } from "next/server";
import { AUES_COORDS, getDistanceMeters, guessAlmatyArea } from "@/lib/geo";

interface NominatimAddress {
  road?: string;
  pedestrian?: string;
  footway?: string;
  house_number?: string;
  amenity?: string;
  building?: string;
  suburb?: string;
  city_district?: string;
  borough?: string;
  neighbourhood?: string;
  quarter?: string;
  city?: string;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));

  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return NextResponse.json(
      { error: "Некорректные координаты" },
      { status: 400 }
    );
  }

  const fallback = guessAlmatyArea(lat, lng);
  const distToAues = getDistanceMeters(lat, lng, AUES_COORDS.lat, AUES_COORDS.lng);
  const nearAues = distToAues <= 260;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=ru&zoom=18&addressdetails=1`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "QauypsizDala/1.0 (Almaty Civic Safety MVP; AUES ORTAQ)",
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });

    clearTimeout(timeout);

    if (!res.ok) {
      return NextResponse.json({
        address: fallback,
        district: nearAues ? "Кампус AUES" : "Алматы",
        exact: false,
      });
    }

    const data = await res.json();
    const addr: NominatimAddress = data?.address || {};

    const street = addr.road || addr.pedestrian || addr.footway || "";
    const house = addr.house_number || "";
    const place = addr.amenity || addr.building || "";
    const district =
      addr.city_district ||
      addr.borough ||
      addr.suburb ||
      addr.quarter ||
      addr.neighbourhood ||
      "";

    const parts: string[] = [];
    if (street) {
      parts.push(house ? `${street}, ${house}` : street);
    } else if (place) {
      parts.push(place);
    }

    if (nearAues && !parts.join(" ").toLowerCase().includes("ауэс")) {
      parts.push("район кампуса AUES");
    } else if (district) {
      parts.push(district);
    }

    const formatted = parts.length > 0 ? parts.join(", ") : fallback;

    return NextResponse.json({
      address: formatted,
      district: nearAues ? "Кампус AUES • Алматы" : district || "Алматы",
      exact: parts.length > 0,
    });
  } catch {
    return NextResponse.json({
      address: fallback,
      district: nearAues ? "Кампус AUES" : "Алматы",
      exact: false,
    });
  }
}
