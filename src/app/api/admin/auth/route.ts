import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  isServiceAuthenticated,
  SERVICE_COOKIE_NAME,
  verifyPin,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export async function GET(req: NextRequest) {
  return NextResponse.json({
    authenticated: isServiceAuthenticated(req),
  });
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const limit = checkRateLimit("admin_pin", ip, 5, 10 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Слишком много попыток входа. Повторите через ${limit.retryAfterSec} сек.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const pin = typeof body?.pin === "string" ? body.pin : "";

    if (!verifyPin(pin)) {
      return NextResponse.json(
        { error: "Неверный PIN-код сотрудника службы." },
        { status: 401 }
      );
    }

    const token = createSessionToken();
    const res = NextResponse.json({ authenticated: true });
    res.cookies.set(SERVICE_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return res;
  } catch {
    return NextResponse.json(
      { error: "Ошибка проверки PIN-кода." },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(SERVICE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
